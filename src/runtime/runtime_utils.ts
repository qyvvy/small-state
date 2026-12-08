import type {
  AnyMachine,
  BuiltinSendableEvent,
  EmittableEvent,
  FnBaseParams,
  LimitedActionFnParams,
  MContext,
  NormalizedTransition,
  ParamsInput,
  SendableEvent,
} from '../machine/m.types'
import { ST_DELIM } from '../shared/constants'
import type { AnyFn } from '../shared/general.types'
import { isPlainObject } from '../shared/utils'
import type { StateRoute } from './r.types'

type MachineGuardFn<C extends MContext, E extends SendableEvent, I, Oi> = (
  ...args: FnBaseParams<C, E, I, Oi>
) => boolean

type MachineActionFn<C extends MContext, Ex extends SendableEvent, I, EM extends EmittableEvent, Oi> = (
  ...args: LimitedActionFnParams<C, Ex, I, EM, Oi>
) => unknown

function x_resolveActionElement<
  TImplementFn extends MachineGuardFn<C, Ex, I, any> | MachineActionFn<C, Ex, I, EM, any>,
  C extends MContext,
  Ex extends SendableEvent | BuiltinSendableEvent,
  I,
  EM extends EmittableEvent = EmittableEvent,
  TTypeArg = Parameters<TImplementFn>[0],
>(
  kind: string,
  type: string | ((arg: TTypeArg) => ReturnType<TImplementFn>) | Record<string, ParamsInput<unknown, C, Ex, I, any>>,
  implRecord: Record<string, TImplementFn>,
  keyParams: unknown = undefined,
): [fn: (arg: TTypeArg) => ReturnType<TImplementFn>] | [fn: TImplementFn, params: undefined | unknown | AnyFn] {
  switch (typeof type) {
    case 'function':
      return [type]
    case 'string':
      if (!Object.hasOwn(implRecord, type)) {
        throw new Error(`unknown ${kind} type: "${type}"`)
      }
      return [implRecord[type]!, keyParams]
    case 'object': {
      const entries = Object.entries(type!)
      if (!(entries.length === 1 && isPlainObject(type))) {
        throw new Error(`invalid ${kind} type: "${JSON.stringify(type)}"`)
      }
      const [key, val] = entries[0]!
      if (!Object.hasOwn(implRecord, key)) {
        throw new Error(`unknown ${kind} type: "${key}"`)
      }
      return [implRecord[key]!, val]
    }
    default:
      throw new Error(`invalid ${kind} type: "${JSON.stringify(type)}"`)
  }
}

/**
 * @param {function|string|Object} type
 * @param {Object} machineGuards
 * @param {*} [keyParams] - ParamsInputArgsOf: type に string (key) を指定したときのみ、これが params として使われる
 * @returns {[function] | [function, params]}
 */
export function resolveGuardElement<
  C extends MContext,
  Ex extends SendableEvent | BuiltinSendableEvent,
  I,
  TImplementFn extends MachineGuardFn<C, Ex, I, any> = MachineGuardFn<C, Ex, I, any>,
>(
  type:
    | string
    | ((arg: Parameters<TImplementFn>[0]) => ReturnType<TImplementFn>)
    | Record<string, ParamsInput<unknown, C, Ex, I, any>>,
  machineGuards: Record<string, TImplementFn>,
  keyParams: unknown = undefined,
) {
  return x_resolveActionElement<TImplementFn, C, Ex, I>('Guard', type, machineGuards, keyParams)
}

/**
 * @param {function|string|Object} type
 * @param {Object} machineActions
 * @param {*} [keyParams] - ParamsInputArgsOf: type に string (key) を指定したときのみ、これが params として使われる
 * @returns {[function] | [function, params]}
 */
export function resolveActionElement<
  C extends MContext,
  Ex extends SendableEvent | BuiltinSendableEvent,
  I,
  EM extends EmittableEvent,
  TTypeArg = LimitedActionFnParams<C, Ex, I, EM, any>[0],
  TImplementFn extends MachineActionFn<C, Ex, I, EM, any> = MachineActionFn<C, Ex, I, EM, any>,
>(
  type: string | ((arg: TTypeArg) => ReturnType<TImplementFn>) | Record<string, ParamsInput<unknown, C, Ex, I, any>>,
  machineActions: Record<string, TImplementFn>,
  keyParams: unknown = undefined,
) {
  return x_resolveActionElement<TImplementFn, C, Ex, I, EM, TTypeArg>('Action', type, machineActions, keyParams)
}

export const runtimeUtils = {
  makeFnBaseParam<C extends MContext, E extends SendableEvent, I>(
    context: C,
    event: E,
    input: I,
  ): FnBaseParams<C, E, I, any>[0] {
    return { context, c: context, event, e: event, input, invokeOutput: undefined }
  },
}

export function readyToEvalGuard<C extends MContext, Ex extends SendableEvent, I>(
  fnBaseParam: FnBaseParams<C, Ex, I, any>[0],
  machineGuards: AnyMachine['internal']['guards'],
  ivkOutputs: Record<string, any>,
) {
  // 使用前後で updateInvokeOutput で invokeOutput を更新すること
  const retFn = (guard: NormalizedTransition['guards'][number]): boolean => {
    const [fn, params] = resolveGuardElement(guard, machineGuards)
    return fn(fnBaseParam, typeof params !== 'function' ? params : params(fnBaseParam))
  }
  retFn.updateInvokeOutput = (ivkOutputKey: string | undefined) => {
    fnBaseParam.invokeOutput = ivkOutputs[ivkOutputKey || '']
  }
  return retFn
}

// 第二引数に指定した道順に沿って、第一引数を辿る関数
export function traverseStateRouteMatch(
  stateRoute: StateRoute,
  stPathSplitted: string[],
): {
  isExhausted: boolean // stPathSplitted の全要素を辿りきったかどうか
  endIdx: number
  remaining?: [StateRoute, startIdx: number, asRootpath?: boolean]
  // asRootpath: remaining は parallel であり、その parent を rootPath として扱う。
} {
  let focusedRoute = stateRoute
  let routeIdx = 0
  const len = stPathSplitted.length
  let i: number
  for (i = 0; i < len; i++, routeIdx++) {
    const sName = stPathSplitted[i]
    const routeEl = focusedRoute[routeIdx]
    if (!routeEl) {
      return { isExhausted: false, endIdx: i, remaining: [focusedRoute, routeIdx] }
    } else if (typeof routeEl === 'string' || 'state' in routeEl) {
      if (routeEl != sName) {
        return { isExhausted: false, endIdx: i, remaining: [focusedRoute, routeIdx] }
      }
      continue
    }
    const { parallel, regions } = routeEl
    if (parallel !== sName) {
      return { isExhausted: false, endIdx: i }
    }
    i += 1
    if (i >= len) {
      return { isExhausted: true, endIdx: i, remaining: [focusedRoute, routeIdx, true] }
    }
    const regionRoute = regions[stPathSplitted[i]!]
    if (!regionRoute) {
      return { isExhausted: false, endIdx: i }
    }
    focusedRoute = regionRoute
    routeIdx = -1 // Starts at -1 so the first iteration sets it to 0.
  }
  return { isExhausted: true, endIdx: i, remaining: [focusedRoute, routeIdx] }
}

export function intoStateList(stateRoute: StateRoute, idx: number = 0, parent: string = ''): string[] {
  if (idx >= stateRoute.length) return [parent]
  const el = stateRoute[idx]!
  if (typeof el === 'string') {
    return intoStateList(stateRoute, idx + 1, `${parent}${ST_DELIM}${el}`)
  } else if ('state' in el) {
    return el.pending
      ? [`${parent}${ST_DELIM}${el}:PENDING`]
      : intoStateList(stateRoute, idx + 1, `${parent}${ST_DELIM}${el}`)
  }
  const { parallel, regions, pending } = el
  if (pending) return [`${parent}${ST_DELIM}${parallel}${ST_DELIM}:PENDING`]
  const ret: string[] = []
  for (const key in regions) {
    ret.push(...intoStateList(regions[key]!, 0, `${parent}${ST_DELIM}${parallel}${ST_DELIM}${key}`))
  }
  return ret
}

// Reports an uncaught error after all currently executing microtasks have completed.
// Includes errors outside the scope of 'small-state', including those caused by 'small-state' itself.
export function reportUnhandledError(err: unknown) {
  setTimeout(() => {
    throw err
  })
}
