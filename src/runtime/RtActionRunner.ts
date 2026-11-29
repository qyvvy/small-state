import type {
  ActionFnParams,
  CheckFn,
  EmittableEvent,
  EnqueueFn,
  FnBaseParams,
  LimitedActionFnParams,
  Machine,
  MContext,
  NormalizedAction,
  ParamsInput,
  ParamsInputArgsOf,
  SendableEvent,
  SendToFn,
  ServiceRecord,
  UpdateFn,
  UpdateFnParam,
} from '../machine/m.types'
import type { Placeholder, Values } from '../shared/general.types'
import { deepFreeze } from '../shared/utils'
import type { RuntimeOutbound } from './r.types'
import { resolveActionElement, resolveGuardElement, runtimeUtils } from './runtime_utils'


function o_evalActionParams<C extends MContext, Ex extends SendableEvent, I>(
  param: unknown | ((arg: FnBaseParams<C, Ex, I>[0]) => unknown),
  context: C,
  event: Ex,
  input: I,
) {
  return typeof param !== 'function' ? param : param(runtimeUtils.makeFnBaseParam(context, event, input))
}


export class RtActionRunner<
  C extends MContext,
  E extends SendableEvent,
  I,
  EM extends EmittableEvent,
  G extends Record<string, Placeholder>,
  A extends Record<string, Placeholder>,
  S extends ServiceRecord,
  Ex extends E = E
> {
  private readonly emit!: RuntimeOutbound<E, EM, S>['emit']
  #shouldUpdateFnBaseParam = true
  #savedFnBaseParam: undefined | ReturnType<typeof runtimeUtils.makeFnBaseParam<C, Ex, I>>
  #updateApplications: UpdateFnParam<C>[] = []
  #enqActions: {
    fn: (...arg: LimitedActionFnParams<C, Ex, I, EM, E>) => unknown
    params: any
  }[] = []
  #isProcessingQueue = false

  constructor(
    public event: Ex,
    public context: Readonly<C>,
    private readonly input: I,
    private readonly machineGuards: Machine<C, E, I, any, any, any, any, any, any>['internal']['guards'],
    private readonly machineActions: Machine<C, E, I, EM, any, any, any, any, any>['internal']['actions'],
    private readonly rtOutbound: RuntimeOutbound<E, EM, S>,
  ) {
    this.emit = rtOutbound.emit
  }

  updateEvent(event: Ex) {
    this.event = event
    this.#shouldUpdateFnBaseParam = true
  }

  #_makeFnBaseParam() {
    if (this.#shouldUpdateFnBaseParam) {
      const { context, event, input } = this
      this.#savedFnBaseParam = runtimeUtils.makeFnBaseParam(context, event, input)
      this.#shouldUpdateFnBaseParam = false
    }
    return this.#savedFnBaseParam!
  }
  makeFnBaseParam = this.#_makeFnBaseParam.bind(this)

  execAction(
    transitionAction: NormalizedAction<C, Ex, I, EM, G, A, S>,
  ) {
    const actionAndParams = resolveActionElement<C, Ex, I, EM, ActionFnParams<C, Ex, I, EM, G, A, S>[0]>(
      transitionAction,
      this.machineActions,
    )
    const { context, event, input, emit } = this
    if (actionAndParams.length === 1) {
      actionAndParams[0]({
        context,
        c: context,
        event,
        e: event,
        input,
        update: this.#update,
        sendTo: this.#sendTo as SendToFn<S>,
        emit,
        check: this.#check as CheckFn<C, Ex, I, G>,
        enqueue: this.#enqueue as EnqueueFn<C, Ex, I, EM, A>,
      })
    } else {
      const [fn, params] = actionAndParams
      fn(
        { context, c: context, event, e: event, input, update: this.#update, emit },
        o_evalActionParams(params, context, event, input),
      )
    }
    this.#applyUpdate()
  }

  processQueue() {
    const { event, input, emit } = this
    const update = this.#update

    // enqueue 中で enqueue したら警告する
    this.#isProcessingQueue = true
    try {
      for (const { fn, params } of this.#enqActions) {
        const { context } = this
        fn(
          { context, c: context, event, e: event, input, update, emit },
          o_evalActionParams(params, context, event, input),
        )
        this.#applyUpdate()
      }
    } finally {
      this.#enqActions = []
      this.#isProcessingQueue = false
    }
  }

  #applyUpdate() {
    const updateApplications = this.#updateApplications
    if (!updateApplications.length) {
      return
    }
    let { context } = this
    for (const updates of updateApplications) {
      const partial = Object.entries(updates).reduce(
        (acc, [key, val]) => {
          acc[key as keyof C] = typeof val === 'function' ? val() : val
          return acc
        },
        {} as Partial<C>,
      )
      context = { ...context, ...partial }
    }
    this.context = deepFreeze(context)
    this.#shouldUpdateFnBaseParam = true
    this.#updateApplications = []
  }

  #_update: UpdateFn<C> = (updates: UpdateFnParam<C>) => {
    if (!updates || typeof updates !== 'object') {
      throw new Error(`RT"${this.rtOutbound.id}"> Invalid updates argument: ${JSON.stringify(updates)}`)
    }
    this.#updateApplications.push(updates)
  }
  #update = this.#_update.bind(this)


  #_check<Gk extends (keyof G & string) | never>(
    type:
      | Gk
      | Values<{
        [K in keyof G & string as unknown extends G[K] ? never : K]: { [K2 in K]: ParamsInput<G[K], C, Ex, I> }
      }>,
    ...args: ParamsInputArgsOf<G, Gk, C, Ex, I>
  ) {
    const { machineGuards, context, event, input } = this
    const [fn, params] = resolveGuardElement<C, Ex, I>(type, machineGuards, args?.[0])
    const fnBaseParam = runtimeUtils.makeFnBaseParam<C, Ex, I>(context, event, input)
    return fn(fnBaseParam, typeof params !== 'function' ? params : params(fnBaseParam))
  }
  #check = this.#_check.bind(this)

  #_sendTo(serviceName: string, ...args: [event: SendableEvent] | [subKey: string | number, event: SendableEvent]) {
    const [subKey, sEvent] = args.length == 2 ? args : (['', args[0]] as const)
    const childKey = subKey || typeof subKey === 'number' ? `${serviceName}:${subKey}` : serviceName
    const { rtOutbound } = this
    if (!Object.hasOwn(rtOutbound.children, childKey)) {
      throw new Error(`RT"${rtOutbound.id}"> Cannot send event to "${childKey}": child not found.`)
    }
    const service = rtOutbound.children[childKey]
    service?.send(sEvent)
  }
  #sendTo = this.#_sendTo.bind(this)

  #_enqueue<Ak extends (keyof A & string) | never>(
    type:
      | Ak
      | Values<{
        [K in keyof A & string as unknown extends A[K] ? never : K]: { [K2 in K]: ParamsInput<A[K], C, Ex, I> }
      }>
      | ((arg: LimitedActionFnParams<C, Ex, I, EM, E>[0]) => unknown),
    ...args: ParamsInputArgsOf<A, Ak, C, Ex, I>
  ) {
    if (this.#isProcessingQueue) {
      throw new Error(`RT"${this.rtOutbound.id}"> Nested enqueue operations are not supported.`)
    }
    const [fn, params] = resolveActionElement<C, Ex, I, EM>(type, this.machineActions, args?.[0])
    this.#enqActions.push({ fn, params })
  }
  #enqueue = this.#_enqueue.bind(this)
}
