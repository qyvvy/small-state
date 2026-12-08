import type {
  BuiltinSendableEvent,
  DoneEBody,
  EmittableEvent,
  FnBaseParams,
  InternalEPayload,
  Machine,
  MContext,
  NormalizedAction,
  NormalizedDefinition,
  SendableEvent,
  ServiceRecord,
  SystemSendableEvent,
} from '../machine/m.types'
import { SystemEventSymbol } from '../machine/m.types'
import { MICROSTEP_LOOP_LIMIT, ST_DELIM } from '../shared/constants'
import type { Placeholder } from '../shared/general.types'
import { splitStPath } from '../shared/utils'
import { RtActionRunner } from './RtActionRunner'
import type { RuntimeOutbound, StateRoute } from './r.types'
import type { TransitionExec } from './runtime_step.core'
import {
  deriveEventTransition,
  evalAlwaysEvent,
  genChildDoneEvents,
  genExitPathsAndDeleteFromCrrStates,
  launchInvocations,
  stopInvocations,
  updateStateRouteForEntry,
} from './runtime_step.core'
import { intoStateList } from './runtime_utils'

function execTExecActions(
  tExecs: TransitionExec[],
  actionRunner: RtActionRunner<any, any, any, any, any, any, any>,
  errLocation?: string,
) {
  let i: number, tExec: TransitionExec, action: NormalizedAction
  try {
    for (tExec of tExecs) {
      const { ivkOutputKey } = tExec
      actionRunner.tapInvokeOutput(ivkOutputKey)
      for ([i, action] of tExec.transition.actions.entries()) {
        actionRunner.execAction(action)
        actionRunner.processQueue()
      }
      actionRunner.untapInvokeOutput()
    }
  } catch (err) {
    const { tIndex, from } = tExec!
    console.error(`small-state: ${String(err)}`, {
      state: from,
      location: `${errLocation}[${tIndex}], actions[${i!}]`,
      rawError: err,
    })
    throw err
  }
}

export function initRuntime<
  C extends MContext,
  E extends SendableEvent,
  I,
  EM extends EmittableEvent,
  G extends Record<string, Placeholder>,
  A extends Record<string, Placeholder>,
  S extends ServiceRecord,
  ND extends NormalizedDefinition,
>(
  realContext: C,
  input: I,
  crrStates: StateRoute,
  machineInternal: Machine<C, E, I, EM, any, G, A, any, ND>['internal'],
  rtOutbound: RuntimeOutbound<E, EM, S>,
) {
  const { definition, guards, actions } = machineInternal
  const { initial } = definition

  const actionRunner = new RtActionRunner<C, E, I, EM, G, A, S>(
    { type: ':init:' } as E,
    realContext,
    input,
    guards,
    actions,
    rtOutbound,
  )

  const tExecs: TransitionExec[] = [
    {
      transition: { to: initial, fullTo: `${ST_DELIM}${initial}`, guards: [], actions: [] },
      ivkOutputKey: undefined,
      from: ':init:',
      tIndex: 0, // dummy
    },
  ]
  const [hasTransitioned, doneEvent] = runMicrosteps(tExecs, crrStates, actionRunner, machineInternal, rtOutbound)

  {
    const { context } = actionRunner
    return { context, crrStates, hasTransitioned, doneEvent }
  }
}

export function macrostep<
  C extends MContext,
  E extends SendableEvent,
  Ex extends E | BuiltinSendableEvent | SystemSendableEvent<E>,
  I,
  EM extends EmittableEvent,
  G extends Record<string, Placeholder>,
  A extends Record<string, Placeholder>,
  S extends ServiceRecord,
  ND extends NormalizedDefinition,
>(
  rawEvent: Ex,
  internalEPayload: InternalEPayload | undefined,
  crrStates: StateRoute,
  actionRunner: RtActionRunner<C, E, I, EM, G, A, S>,
  machineInternal: Machine<C, E, I, EM, any, G, A, any, ND>['internal'],
  rtOutbound: RuntimeOutbound<E, EM, S>,
) {
  const { guards, stateCatalog, topLvDefItem } = machineInternal

  if (SystemEventSymbol in rawEvent) {
    actionRunner.updateEvent(rawEvent.body as E)
  }

  const tExecs = deriveEventTransition(
    rawEvent.type,
    internalEPayload,
    actionRunner.makeFnBaseParamWithoutIvkOutput(),
    crrStates,
    guards,
    stateCatalog,
    topLvDefItem,
    rtOutbound.ivkOutputs,
  )
  execTExecActions(tExecs, actionRunner)

  if (SystemEventSymbol in rawEvent) {
    actionRunner.updateEvent(rawEvent.trigger)
  }

  const [hasTransitioned, doneEvent] = runMicrosteps(tExecs, crrStates, actionRunner, machineInternal, rtOutbound)

  {
    const { context } = actionRunner
    return { context, crrStates, hasTransitioned, doneEvent }
  }
}

function runMicrosteps<
  C extends MContext,
  E extends SendableEvent,
  I,
  EM extends EmittableEvent,
  G extends Record<string, Placeholder>,
  A extends Record<string, Placeholder>,
  S extends ServiceRecord,
  ND extends NormalizedDefinition,
>(
  tExecs: TransitionExec[],
  crrStates: StateRoute,
  actionRunner: RtActionRunner<C, E, I, EM, G, A, S>,
  machineInternal: Machine<C, E, I, EM, any, G, A, any, ND>['internal'],
  rtOutbound: RuntimeOutbound<E, EM, S>,
) {
  const internalQueue: Array<[SendableEvent, InternalEPayload]> = []

  let [hasTransitioned, doneEvent] = runExitAndEntryThenAlways(
    tExecs,
    crrStates,
    actionRunner,
    machineInternal,
    rtOutbound,
    internalQueue,
  )

  const { guards, stateCatalog, topLvDefItem } = machineInternal
  const { makeFnBaseParamWithoutIvkOutput } = actionRunner
  while (internalQueue.length) {
    const [event, payload] = internalQueue.shift()!
    const savedEvent = actionRunner.event
    actionRunner.updateEvent(event as E)
    const internalTExecs = deriveEventTransition(
      event.type,
      payload,
      makeFnBaseParamWithoutIvkOutput(),
      crrStates,
      guards,
      stateCatalog,
      topLvDefItem,
      rtOutbound.ivkOutputs,
    )

    execTExecActions(internalTExecs, actionRunner)
    actionRunner.updateEvent(savedEvent as E)

    let tmp: boolean
      ;[tmp, doneEvent] =
        runExitAndEntryThenAlways(internalTExecs, crrStates, actionRunner, machineInternal, rtOutbound, internalQueue)
    hasTransitioned ||= tmp
  }

  return [hasTransitioned, doneEvent] as const
}

function runExitAndEntryThenAlways<
  C extends MContext,
  E extends SendableEvent,
  I,
  EM extends EmittableEvent,
  G extends Record<string, Placeholder>,
  A extends Record<string, Placeholder>,
  S extends ServiceRecord,
  ND extends NormalizedDefinition,
>(
  tExecs: TransitionExec[],
  crrStates: StateRoute,
  actionRunner: RtActionRunner<C, E, I, EM, G, A, S>,
  machineInternal: Machine<C, E, I, EM, any, G, A, any, ND>['internal'],
  rtOutbound: RuntimeOutbound<E, EM, S>,
  internalQueue: Array<[SendableEvent, InternalEPayload]>,
) {
  let [alwaysTExecs, hasTransitioned, doneEvent] = exitAndEntry(
    tExecs,
    crrStates,
    actionRunner,
    machineInternal,
    rtOutbound,
    internalQueue,
  )

  let i = 0
  while (alwaysTExecs.length) {
    let tmp: boolean
      ;[alwaysTExecs, tmp, doneEvent] = exitAndEntry(
        alwaysTExecs,
        crrStates,
        actionRunner,
        machineInternal,
        rtOutbound,
        internalQueue,
      )
    hasTransitioned ||= tmp
    if (++i > MICROSTEP_LOOP_LIMIT) {
      throw new Error(
        `RT"${rtOutbound.id}"> The ':always:' loop has exceeded the maximum number of microsteps. For an ':always:' transition, you must specify either a guard condition or a next state.\n  in states: ${JSON.stringify(intoStateList(crrStates))}`,
      )
    }
  }
  return [hasTransitioned, doneEvent] as const
}

function exitAndEntry<
  C extends MContext,
  E extends SendableEvent,
  Ex extends E | BuiltinSendableEvent | SystemSendableEvent<E>,
  I,
  EM extends EmittableEvent,
  G extends Record<string, Placeholder>,
  A extends Record<string, Placeholder>,
  S extends ServiceRecord,
  ND extends NormalizedDefinition,
>(
  tExecs: TransitionExec[],
  crrStates: StateRoute,
  actionRunner: RtActionRunner<C, E, I, EM, G, A, S>,
  { guards, services, stateCatalog, definition }: Machine<C, E, I, EM, any, G, A, any, ND>['internal'],
  rtOutbound: RuntimeOutbound<E, EM, S>,
  internalQueue: Array<[SendableEvent, InternalEPayload]>,
): [TransitionExec[], hasTransitioned: boolean, doneEvent: DoneEBody<unknown> | undefined] {
  let doneEvent: DoneEBody<unknown> | undefined

  // Exit:
  for (const { lca, transition } of tExecs) {
    if (lca === undefined) {
      continue
    }
    {
      const exitPaths = genExitPathsAndDeleteFromCrrStates(crrStates, lca, transition.fullTo!)
      let i: number, action: NormalizedAction
      try {
        for (const pth of exitPaths) {
          const { def } = stateCatalog.get(pth)!
          const { exitHooks, ivkOutputKey, invocations } = def
          if (exitHooks) {
            actionRunner.tapInvokeOutput(ivkOutputKey)
            for ([i, action] of exitHooks.entries()) {
              actionRunner.execAction(action)
              actionRunner.processQueue()
            }
            actionRunner.untapInvokeOutput()
          }
          if (invocations.length) {
            stopInvocations(invocations, rtOutbound)
          }
          delete rtOutbound.ivkOutputs[pth]
        }
      } catch (err) {
        console.error(`small-state: ${String(err)}`, {
          runtimeId: rtOutbound.id,
          state: lca,
          location: `exitHooks[${i!}]`,
          rawError: err,
        })
        throw err
      }
    }
  }

  const { makeFnBaseParamWithoutIvkOutput } = actionRunner
  const stChangingTExecs = tExecs.filter(({ transition: { fullTo } }) => fullTo) as Required<TransitionExec>[]

  // Entry:
  // NOTE: updateStateRouteForEntry は stChangingTExecs が空でも末端リーフ追加して遷移先とするので遷移先がなければ明示的にスキップする必要がある
  if (stChangingTExecs.length) {
    const accReachedFinal: [
      pPath: string,
      ivkOutputKey: string | undefined,
      isRegionChild: boolean | undefined,
      final: boolean | ((args: FnBaseParams<C, Ex, I, any>[0]) => unknown),
    ][] = []

    const fullToSplittees = stChangingTExecs.map(({ transition }) => splitStPath(transition.fullTo!))
    const enteredStItemDefs = updateStateRouteForEntry(fullToSplittees, crrStates, definition)
    let i = 0,
      j: number,
      action: NormalizedAction
    try {
      for (const [def, additional] of enteredStItemDefs) {
        const { ivkOutputIdx, ivkOutputKey, invocations, entryHooks, final, pPath } = def
        const pending = additional.pending
        const pth = `${pPath}${ST_DELIM}${additional.stateName}`
        actionRunner.tapInvokeOutput(ivkOutputKey)
        if (!pending && entryHooks) {
          for ([j, action] of entryHooks.entries()) {
            actionRunner.execAction(action)
            actionRunner.processQueue()
          }
        }
        if (final) {
          if (!pPath) {
            doneEvent = {
              type: ':done:',
              output: typeof final === 'function' ? final(makeFnBaseParamWithoutIvkOutput(true)) : undefined,
            }
          } else {
            accReachedFinal.push([pPath, ivkOutputKey, additional.isRegionChild, final])
          }
        } else if (invocations.length && (ivkOutputIdx < 0 || pending)) {
          launchInvocations(invocations, ivkOutputIdx, pth, makeFnBaseParamWithoutIvkOutput(true), services, rtOutbound)
        }
        actionRunner.untapInvokeOutput()
        i += 1
      }
    } catch (err) {
      const pth = ST_DELIM + fullToSplittees[i]?.join(ST_DELIM)
      console.error(`small-state: ${String(err)}`, {
        runtimeId: rtOutbound.id,
        state: pth,
        location: `entryHooks[${j!}]`,
        rawError: err,
      })
      throw err
    }
    internalQueue.push(
      ...genChildDoneEvents(accReachedFinal, actionRunner.makeFnBaseParamWithIvkKey, crrStates, stateCatalog),
    )
  }

  const alwaysTExecs = evalAlwaysEvent(
    makeFnBaseParamWithoutIvkOutput(),
    crrStates,
    guards,
    stateCatalog,
    rtOutbound.ivkOutputs,
  )
  execTExecActions(alwaysTExecs, actionRunner, ':always:')

  return [alwaysTExecs, !!stChangingTExecs.length, doneEvent]
}
