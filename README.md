# small-state

This README.md was automatically translated from the Japanese version and may contain inaccuracies. For accurate information, please refer to [the Japanese version](https://github.com/qyvvy/small-state/blob/main/README.ja.md).

---

A state machine library inspired by [XState](https://stately.ai/docs/xstate).

## Features & Advantages

- TypeScript support
- Low verbosity / Minimal boilerplate
- Clean syntax that is hard to get lost in


## Installation

```
npm i small-state
```


## What is an FSM (Finite State Machine)?

A Finite State Machine is a computational model defined by a finite number of states and transitions between those states.

When the machine is in a specific state and an event is sent to it, it executes the specified logic for that event, updates its internal context/state, and optionally transitions to another state.<br>
When dealing with complex states and conditional branching, state machines demonstrate immense value by reducing programming bugs and improving code readability.

## Guide

### on, entryHook, exitHook

```ts
const powerMachine = makeMachine({}, ({ on, entryHook, exitHook }) => ({
  OFF: [
    entryHook(() => console.log('Entering OFF state')),
    exitHook(() => console.log('Exiting OFF state')),
    on('turnOn', { to: 'ON' })
  ],
  ON: [
    entryHook(() => console.log('Entering ON state')),
    exitHook(() => console.log('Exiting ON state')),
    on('turnOff', { to: 'OFF' })
  ]
}))
```

`on` takes an event name and an object. In response to a `send` of that event, it transitions states via the `to` property or triggers side effects via the `actions` property.<br>
Special event names provided by the system include ':always:'. These fire when the machine enters certain states or conditions.<br>
`entryHook` and `exitHook` trigger side effects when entering and exiting a state.

### subStates

```ts
const orderMachine = makeMachine({}, ({ on, subStates }) => ({
  idle: [
    on('start', { to: '/processing/payment' })
  ],
  processing: [
    subStates({
      payment: [
        on('paymentSuccess', { to: 'shipping' })
      ],
      shipping: [
        on('shipped', { to: '/completed' })
      ]
    })
  ],
  completed: null,
}))
```

`subStates` creates nested states.<br>
To specify a parent or outer state directly as a transition target from a nested state, prefix it with '/' as an absolute path, such as '/completed'.

### parallel

```ts
const checkoutMachine = makeMachine({}, ({ on, parallel }) => ({
  cart: [
    on('checkout', { to: 'checkout' })
  ],
  checkout: [
    parallel({
      payment: [{
        processing: [
          on('paymentSuccess', { to: 'completed' }),
          on('paymentFailed', { to: 'failed' }),
        ],
        completed: null,
        failed: null,
      }],
      delivery: [{
        checking: [
          on('addressValid', { to: 'confirmed' }),
          on('addressInvalid', { to: 'invalid' }),
        ],
        confirmed: null,
        invalid: null,
      }],
    }),
    on(':childDone:', { to: 'finished' })
  ],
  finished: null,
}))
```

Entering a state with `parallel` lets you hold multiple parallel states simultaneously. In this example, `snapshot.states` becomes `['/checkout/payment/processing', '/checkout/delivery/checking']`.<br>
When all parallel child states reach a final state, the special event ':childDone:' fires.<br>

Note: A top-level/parent state cannot currently be made parallel directly.<br>
Note: The parallel API is not ideal and may change in the future.<br>

### invoke

Because small-state runs synchronously, async functions cannot be used in almost all places.<br>
However, async functions can be used in `invoke` and `services`.

```ts
async function fetchUser(userId: string) {
  const res = await fetch(`https://example.com/users/${userId}`)
  if (!res.ok) {
    throw new Error('API Error')
  }
  return res.json()
}

const userMachine = makeMachine({
  initContext: () => ({
    userId: '1',
    user: null as any,
    error: null as string | null,
  }),
  services: {
    fetchUser
  }
}, ({ on, invoke }) => ({
  idle: [
    on('fetch', { to: 'loading' })
  ],
  loading: [
    invoke(
      'fetchUser',
      { input: ({ c }) => c.userId },
      on(':done:', { to: 'success', actions: ({ e, update }) => update({ user: e.output }) }),
      on(':error:', { to: 'failure', actions: ({ e, update }) => update({ error: String(e.error) }) }),
    )
  ],
  success: [
    on('fetch', { to: 'loading' })
  ],
  failure: [
    on('retry', { to: 'loading' })
  ]
}))
```

The first argument to `invoke` can be a name registered in `services` or an async function passed directly.<br>
You can specify the value passed to the function with the `input` option.<br>
You can define handlers for async completion and failure using the special event names ':done:' and ':error:'.

```ts
const machine = makeMachine({
  types: {
    events: {} as
      | { type: 'start' }
      | { type: 'cancel' }
      | { type: 'decide', targetId: number }
      | { type: 'close' }
  },
  services: {
    fetchAllTabIds,
  }
}, ({ on, invoke }) => ({
  idle: [
    on('start', { to: 'processing' })
  ],
  processing: [
    invoke('fetchAllTabIds', [
      on('cancel', { to: 'idle' }),
      on('decide', {
        to: 'finished', actions: ({ update, e, invokeOutput }) => {
          update(doSomething(e.targetId, invokeOutput))
        }
      })
    ])
  ],
  finished: [
    on('close', { to: 'idle' })
  ]
}))
```

When you don't want to assign the result of invoke into context every time, you can pass a state definition array as the trailing argument to invoke and reference the result as `invokeOutput` inside it. `invokeOutput` is reset when exiting that state.<br>
Since you can also pass a synchronous function to invoke, this is also useful for preparing a value used only within that state.

```ts
const childMachine = makeMachine({
  types: {
    emittable: {} as { type: 'updated', count: number }
  },
  initContext: () => ({
    count: 0,
  })
}, ({ on }) => ({
  active: [
    on('increment', {
      actions: [
        ({ update, c }) => update({ count: c.count++ }),
        ({ emit, c: { count } }) => emit({ type: 'updated', count })
      ]
    }),
    on('reset', { actions: ({ update }) => update({ count: 0 }) })
  ]
}))

const parentMachine = makeMachine({
  services: {
    child: childMachine,
  },
  initContext: () => ({ childCount: 0 })
}, ({ on, invoke }) => ({
  running: [
    invoke(
      'child',
      on('updated', { actions: ({ update, e }) => update({ childCount: e.count }) })
    ),
    on('incrementChild', { actions: ({ sendTo }) => sendTo('child', { type: 'increment' }) })
  ],
}))
```

You can also pass a machine to `invoke`. When a machine is registered in `services`, the parent machine can send events to the child using `sendTo` with that service name.<br>
The child can send events to the parent via `emit`, and the parent can receive them through `on` inside `invoke`.<br>
In this example, the parent sends an 'increment' event to the child via `sendTo`, the child emits 'updated' to the parent, and the parent receives it inside `invoke`.

### Runtime

```ts
const someRt = makeRuntime(someMachine)
someRt.subscribe((ss) => {
  if (ss.runtimeStatus === 'done') {
    console.log(ss.output)
    return
  }
})
someRt.start()
```

Passing a machine definition to `makeRuntime` gives you a runtime.<br>
Calling `.getSnapshot()` on the runtime returns a snapshot of its state at that moment.<br>
Using `.subscribe` lets you inspect the snapshot whenever it updates.<br>
A newly created runtime does not run until `.start()` is called; if you want it already running upon creation, use `runMachine` instead.



## Sample

Modal Window:

```ts
import { makeMachine, makeRuntime } from "small-state";

type FormData = { title: string; description: string }
const INITIAL_CONTEXT = { data: { title: '', description: '' }, error: null }

const formMachine = makeMachine(
  {
    name: 'form',
    types: {
      context: {} as { data: FormData; error: string | null },
      events: {} as
        | { type: 'open' }
        | { type: 'cancel' }
        | { type: 'updateTitle'; value: string }
        | { type: 'updateDescription'; value: string }
        | { type: 'next' }
        | { type: 'back' }
        | { type: 'submit' },
    },
    guards: {
      validStep1: ({ c }) => c.data.title.trim().length > 0,
      validStep2: ({ c }) => c.data.description.trim().length > 0,
    },
    services: {
      postData: async (data: FormData) => {
        await api.post(data)
      },
    },
    initContext: () => INITIAL_CONTEXT,
  },

  ({ on, subStates, invoke }) => ({
    idle: [on('open', { to: 'modal', actions: ({ update }) => update(INITIAL_CONTEXT) })],
    modal: [
      on('cancel', { to: 'idle' }),
      subStates({
        step1: [
          on('updateTitle', {
            actions: ({ update, e, c }) => update({ data: { ...c.data, title: e.value }, error: null }),
          }),
          on('next', [
            { guard: 'validStep1', to: 'step2', actions: ({ update }) => update({ error: null }) },
            { actions: ({ update }) => update({ error: 'Please enter a title.' }) },
          ]),
        ],
        step2: [
          on('updateDescription', {
            actions: ({ update, e, c }) => update({
              data: { ...c.data, description: e.value }, error: null,
            }),
          }),
          on('back', { to: 'step1', actions: ({ update }) => update({ error: null }) }),
          on('submit', [
            { guard: 'validStep2', to: '/submitting', actions: ({ update }) => update({ error: null }) },
            { actions: ({ update }) => update({ error: 'Please enter a description.' }) },
          ]),
        ],
      }),
    ],
    submitting: [
      invoke(
        'postData',
        { input: ({ c }) => c.data },
        on(':done:', { to: 'idle' }),
        on(':error:', {
          to: '/modal/step2',
          actions: ({ update }) => update({ error: 'Failed to submit the post.' })
        }),
      ),
    ],
  }),
)


const rt = makeRuntime(formMachine).start()
console.assert(rt.stateValue === '/idle')

rt.send('open')
console.assert(rt.stateValue === '/modal/step1')

rt.send({ type: 'updateTitle', value: 'Coffee' })
console.assert(rt.context.data.title === 'Coffee')

rt.send('next')
console.assert(rt.stateValue === '/modal/step2')

rt.send({ type: 'updateDescription', value: 'A popular beverage made from roasted coffee beans.' })
console.assert(rt.context.data.description === 'A popular beverage made from roasted coffee beans.')

rt.send('submit')
console.assert(rt.stateValue === '/submitting')

await waitFor(rt, (ss) => ss.stateValue !== 'submitting')
console.assert(rt.stateValue === '/idle')
```


## Example

First, define a state machine using `makeMachine`.

```ts
import { makeMachine } from 'small-state'

const loginMachine = makeMachine(
  {
    name: 'login',
    types: {
      context: {} as { failedAttempts: number },
      events: {} as
        | { type: 'LOGIN_FAILED' }
        | { type: 'LOGIN_SUCCESS' }
        | { type: 'UNLOCK' },
    },
    initContext: () => ({ failedAttempts: 0 }),
  },
  ({ on }) => ({
    idle: [
      on('LOGIN_FAILED', [
        {
          to: 'locked',
          guard: ({ context }) => context.failedAttempts >= 1,
          actions: ({ update, context }) => update({ failedAttempts: context.failedAttempts + 1 }),
        },
        {
          actions: ({ update, context }) => update({ failedAttempts: context.failedAttempts + 1 }),
        },
      ]),
      on('LOGIN_SUCCESS', { to: 'loggedIn' }),
    ],
    locked: [
      on('UNLOCK', { to: 'idle', actions: ({ update }) => update({ failedAttempts: 0 }) })
    ],
    loggedIn: null,
  }),
)
```

This state machine has three states: `idle`, `locked`, and `loggedIn`.<br>
When unspecified, the initial state defaults to the first defined state (in this case, `idle`).

To execute this machine, pass it to `makeRuntime`.

```ts
import { makeRuntime, type Runtime } from 'small-state'

const logRuntime = (idx: number, { runtimeStatus, stateValue, context }: Runtime<any>) =>
  console.log(idx, { runtimeStatus, stateValue, context })

const loginRt = makeRuntime(loginMachine)
logRuntime(0, loginRt)
/*
  0 {
    runtimeStatus: "notStarted",
    stateValue: undefined,
    context: {
      failedAttempts: 0,
    },
  }
*/
```

A newly created runtime remains paused with `runtimeStatus: "notStarted"` until `.start()` is called.<br>In this state, `stateValue` is `undefined`.

```ts
loginRt.start()
showStatus(1, loginRt)
/*
  1 {
    runtimeStatus: "active",
    stateValue: "/idle",
    context: {
      failedAttempts: 0,
    },
  }
*/
```

Calling `.start()` changes `runtimeStatus` to `"active"`. `stateValue` points to the current state. Since it is currently in the `"idle"` state, the path is `"/idle"`.<br>
Note that state values are represented by full paths, so they start with a leading `"/"`.

```ts
loginRt.send('LOGIN_FAILED')
showStatus(2, loginRt)
/*
  2 {
    runtimeStatus: "active",
    stateValue: "/idle",
    context: {
      failedAttempts: 1,
    },
  }
*/
```

When sending a `LOGIN_FAILED` event, the machine evaluates the `guard` functions in the `LOGIN_FAILED` definition array sequentially. It executes the `actions` of the first matching element.

```ts
[
  {
    to: 'locked',
    guard: ({ context }) => context.failedAttempts >= 2,
    actions: ({ update, context }) => update({ failedAttempts: context.failedAttempts + 1 }),
  },
  {
    actions: ({ update, context }) => update({ failedAttempts: context.failedAttempts + 1 }),
  },
]
```

Since `failedAttempts` in `context` is 0, it fails the guard condition of the first element and matches the second element instead. (An element without a `guard` matches unconditionally.)<br>
`context` is updated, incrementing `failedAttempts` by +1 to 1.

```ts
loginRt.send('LOGIN_FAILED')
showStatus(3, loginRt)
loginRt.send('LOGIN_FAILED')
showStatus(4, loginRt)
/*
  3 {
    runtimeStatus: "active",
    stateValue: "/idle",
    context: {
      failedAttempts: 2,
    },
  }
  4 {
    runtimeStatus: "active",
    stateValue: "/locked",
    context: {
      failedAttempts: 3,
    },
  }
*/
```

Sending `LOGIN_FAILED` two more times increases `failedAttempts` to 2 or more, fulfilling the condition `guard: ({ context }) => context.failedAttempts >= 2`. The `to` property represents the transition destination. If `to` is specified, the machine transitions to that state after executing `actions`. In this case, it transitions to the `"locked"` state, making `stateValue` equal to `"/locked"`.

```ts
loginRt.send('LOGIN_FAILED')
showStatus(5, loginRt)
/*
  5 {
    runtimeStatus: "active",
    stateValue: "/locked",
    context: {
      failedAttempts: 3,
    },
  }
*/
```

The `locked` state has no event handler defined for `LOGIN_FAILED`, so sending this event produces no effect.

```ts
loginRt.send('UNLOCK')
showStatus(6, loginRt)
/*
  6 {
    runtimeStatus: "active",
    stateValue: "/idle",
    context: {
      failedAttempts: 0,
    },
  }
*/
```

Triggering the `UNLOCK` event resets `failedAttempts` back to 0 and transitions back to `"idle"`.

```ts
loginRt.send('LOGIN_SUCCESS')
showStatus(7, loginRt)
/*
  7 {
    runtimeStatus: "done",
    stateValue: "/loggedIn",
    context: {
      failedAttempts: 0,
    },
  }
*/
```

When receiving `LOGIN_SUCCESS` while in `idle`, it transitions to `"loggedIn"`.<br>
Since `loggedIn` is defined as `null`, it acts as a final state. The machine stops execution, and `runtimeStatus` becomes `"done"`.



## API

### Types

- Machine Definition
  - `type AnyMachine = Machine<any, any, any, any, any, any, any, any, any>`
    - Any machine instance.
  - `type MContext = Record<string, any>`
    - Context object representing state variables held inside the machine.
    - Properties starting with `_` are internal to the machine and hidden from external visibility. Properties starting with `_` are also removed from snapshots.
  - `type SendableEvent = { type: string; [key: string]: any }`
    - Events sent to the state machine from external callers via `runtime.send` or `sendTo`.
  - `type EmittableEvent = { type: string; [key: string]: any }`
    - Events emitted externally from inside the state machine via `emit`.
  - `type ServiceFn<TInput = any> = (input: TInput, emit: Emit<EmittableEvent>, listen: Listen<SendableEvent>, signal: AbortSignal) => unknown`
    - Function signature for service functions passed to `MachineConfig.services` or `invoke`.
    - Events sent via `emit` or received via `listen` inside a service function are scoped to types defined specifically for that service function, rather than the parent machine's event type.
    - `input: any` - Value passed via the `input` option of `invoke`.
    - `emit: (event: EmittableEvent) => void`
      - Function to communicate from child to parent. Event objects passed to this function can be subscribed to by the parent using the `on` helper.
    - `listen: (listener: (event: SendableEvent) => void) => void`
      - Registers a listener to subscribe to events sent from the parent via `sendTo`.
    - `signal: AbortSignal`
      - Signal object used internally by the function to check if it has been stopped. When `signal.aborted` is `true`, the function is considered stopped (e.g., due to exiting the state).
  - `type Emit<EM extends EmittableEvent> = (event: EM) => void`
    - By providing `Emit` with generic type parameters to the second argument of a service function wrapped in `defServiceFn`, the parent machine can recognize the emitted event types at type level.
  - `type ListenFn<E extends SendableEvent> = (listener: (event: E) => void) => void`
    - By providing `ListenFn` with generic type parameters to the third argument of a service function wrapped in `defServiceFn`, the service can accept specific `SendableEvent` types sent from the parent via `sendTo`.
- Runtime
  - `type RuntimeStatus = 'notStarted' | 'active' | 'stopped' | 'done' | 'error'`
    - Execution status of the runtime.
    - `'notStarted'` - `.start()` has not been called yet.
    - `'active'` - `.start()` has been called and the machine is running.
    - `'stopped'` - `.stop()` was called and execution is halted.
    - `'done'` - Entered the final state, completed, and successfully stopped.
    - `'error'` - Execution stopped due to an error.
  - `type Runtime<M AnyMachine extends>`
  - `type Snapshot<M AnyMachine extends>` - Refer to the Runtime getSnapshot section.

### Utility Functions

- `isMachine(v: unknown): v is AnyMachine` - Determines whether the argument is a machine.
- `isRuntime(v: unknown): v is Runtime<AnyMachine>` - Determines whether the argument is a runtime.
- `defServiceFn(serviceFn): ServiceFn`
  - Defines a service function.
  - Passing plain functions directly to `invoke` or defining them outside a machine configuration might cause type inference to break. Wrapping them with `defServiceFn` preserves type inference.
- `waitFor(runtime, cond, options?): Promise<Snapshot>` - Waits until the specified `runtime` satisfies the given condition, then returns the `snapshot` captured when the wait completes.
  - `runtime` - The target runtime.
  - `cond: (snapshot: Snapshot) => boolean` - Waits until this function returns `true`.
  - `options: { timeout?: number }`
    - `timeout` - Stops waiting after the specified number of milliseconds has elapsed.

### Primary Functions

- `makeMachine(config, states): Machine` - Creates a machine definition.
- `makeRuntime(machine, option?): Runtime` - Creates an executable runtime instance for a machine.
- `runMachine(machine, option?): Runtime` - Creates a runtime and returns it already started.


### Reserved Event Types

Event types enclosed with `:` at the beginning and end, such as `':fooBar:'`, may be used by the system.
While handling these special event types, functions receive a dedicated event object, whereas once processing exits them, the event that triggered the transition is passed again.

The following event names are currently reserved:

- Inside standard states
  - `':always:'` - Fires whenever a snapshot update occurs, such as immediately after transitioning to a state or after updating the context.
  - `':childDone:'` - Fires when all child substates or parallel states reach a final state.
- Inside `invoke`
  - `{type: ':done:', output: unknown}` - Fires when the invoked service completes successfully.
  - `{type: ':error:', error: unknown}` - Fires when the invoked service terminates with an error.

### `makeMachine(config: MachineConfig, defineStates: (tools)=>Record<string, StateDefinition>): Machine`

#### makeMachine > `MachineConfig`

A dictionary object containing basic machine settings and configuration properties:

- `types?: { context?: C; events?: E; emittable?: EM; input?: I; output?: O }`
  - Specifies types for each entity using the pattern `{}` as `...`.
    - `context: Record<string, any>` - Values readable and writable inside and outside the machine. Properties starting with `_` are private internal values and are not exposed externally.
    - `events: SendableEvent` - Events that can be sent to the machine from the outside.
    - `emittable: EmittableEvent` - Events that can be emitted outward from the machine.
    - `input: any` - Type of input data supplied when initializing the machine.
    - `output: any` - Type of return value output when the machine finishes execution.
  - Type definitions use `{}` as `...` instead of standard type parameters to allow partial type specification while retaining type inference.

- `name?: string`
  - Name of the machine. Used for logging or generating runtime IDs.
- `initialState?: string`
  - Name of the initial state when starting the machine.
- `initContext?: (input: I) => C`
  - Function returning initial context data when the machine starts. Highly recommended when state context is used.
- `output?: (args: CommonArgs) => O`
  - Function executed when the machine reaches a `final` state, returning the machine's final output value. Accessible via `snapshot.output` on the runtime.
  - When the machine is invoked as a child service, this value is passed as the `output` property of the parent machine's `{type: ':done:', output: O}` event.
  - The event argument passed to this function is also of type `{type: ':done:', output: unknown}`. The `output` parameter contains the value produced by the final state options, or `undefined` if none was emitted.
- `guards?: Record<string, (args: CommonArgs, params: unknown)=>boolean>`
  - Register guard functions used to evaluate transition eligibility. Registered guard functions can be referenced by string names.
  - If a guard accepts parameters via its second argument `params`, pass an object formatted as `{[guardName: string]: ParamsValueOrFn}` (where the value is either a parameter value or a function returning it) instead of a simple string name when referencing the guard.
- `actions?: Record<string, (arg: {context, c, event, e, input, update, emit, invokeOutput}, params: unknown)=>unknown>`
  - Register side-effect action functions to execute during transitions. Registered actions can be referenced by string names.
  - If an action accepts parameters via its second argument `params`, pass an object formatted as `{[actionName: string]: ParamsValueOrFn}` (where the value is either a parameter value or a function returning it) instead of a simple string name when calling the action.
- `services?: Record<string, AnyMachine | ServiceFn>`
  - Dictionary mapping service names to machine definitions or service functions. Services can be started using `invoke`.
  - Async functions are supported. Currently, running an async function as a service is the only way `small-state` manages async operations.
  - A service function receives 4 arguments, and its return value is treated as `output`. See `ServiceFn` section.
  - When defining a service function outside `makeMachine`, wrap it with `defServiceFn`.

#### makeMachine > `defineStates: (tools: {on, entryHook, exitHook, subStates, parallel, invoke})=> Record<string, StatesDefinition>`

A function accepting an object of helper utilities as parameters and returning state definitions.
The dictionary object returned key-maps state names to either definition arrays or `null`.

Setting a state's value to `null` designates it as a final state. Immediately upon entering a `null` state, if it is a substate of a parent state, that substate is considered complete. If it is a top-level state, the entire state machine completes execution.

Elements inside a state definition array can be configuration objects or return values from helper tools.
When providing a configuration object, the following properties can be set:

- `final?: boolean | (args: CommonArgs) => any`
  - When set to `true`, the state is considered a final state. Useful when you need to specify other properties (such as `entryHook`) on a final state. If no extra hooks are needed, setting the state value to `null` directly instead of an array is equivalent.
  - When passing a function, its return value is forwarded to the `output` property of the `':done:'` event.


The following helper functions are provided in `tools`:

- `on(eventType: string, exec: Exec|Exec[])`
  - Defines action handling in response to received `SendableEvent`s when in this state. If an array of `Exec` objects is provided, only the action matching the first satisfied `guard` executes.
  - `eventType: string`
    - Defines actions triggered when this event is sent. Built-in special event types include `':always:'` and `':childDone:'`.
      - While handling these special event types, functions receive a dedicated event object, whereas once processing exits them, the event that triggered the transition is passed again.
      - `':always:'` - Executed immediately after one processing loop finishes, such as right after transitioning into the state or updating the context. Be careful: unless you add a condition with a `guard` or ensure the state is exited with `to`, it will run indefinitely.
      - `':childDone:'` - Fires when child `subState`s or `parallel` states under this state reach a final state. Formatted as an event of type `{type: ':childDone:', output: unknown}`, where `output` contains values emitted by child final states.
  - `Exec` - Configuration object containing the following properties:
    - `guard?: OneOrMany<string | (args: CommonArgs)=>boolean>`
      - Accepts a boolean function or guard name(s) registered in `MachineConfig.guards`. When providing an array, all guard conditions must evaluate to `true`.
      - When `eventType` fires, `guard` conditions are evaluated in sequence. The first matching `Exec` executes.
    - `actions?: OneOrMany<string | ActionFn>`
      - Accepts action function(s) or action name(s) registered in `MachineConfig.actions`. Arrays of actions execute sequentially from top to bottom.
      - Actions handle side-effects such as context updates or messaging external services.
    - `to?: string` - Target state name for state transition. Transitions to the specified state after executing actions.
      - Providing a simple state name resolves state targets relative to child states first, followed by sibling states.
      - Paths starting with `./` (e.g., `'./foo'`) search strictly within child states.
      - Paths starting with `../` (e.g., `'../foo'`) search strictly within sibling states.
      - Absolute paths starting with `/` (e.g., `'/path/to/state'`) resolve from the root machine level. Absolute paths are required to target states outside child or sibling trees.

- `entryHook(...actions: ActionFn[])`
  - Actions executed immediately upon entering the state. When multiple actions are passed via variadic arguments, they execute in parameter order. Runs before events configured via `on(':always:', ...)`.
- `exitHook(...actions: ActionFn[])`
  - Actions executed right before leaving the state. Executes sequentially in parameter order when multiple actions are supplied.
- `subStates(stateDefinitions: Record<string, StateDefinition>, initialState?: string)`
  - Can only be specified once per state and cannot be combined with `parallel` (doing so raises a definition error).
  - Defines nested child substates. `stateDefinitions` follows the same structure as the return value of `makeMachine`'s state factory (dictionary mapping state names to arrays or `null`).
  - When a substate reaches a final state, it triggers the parent state's `':childDone:'` event if one is defined.
  - Entering a state with defined substates automatically activates its `initialState`. If `initialState` is omitted, it defaults to the first defined substate.
- `parallel(parallelDefinition: { [Region: string]: [Record<string, StateDefinition>] | [MetaItem[], Record<string, StateDefinition>] })`
  - Can only be specified once per state and cannot be combined with `subStates` (doing so raises a definition error).
  - Defines concurrent state regions that execute simultaneously. States defined inside contain regions (child states) and nested sub-tree states. All region child states remain active concurrently as long as the parent state is active.
  - Accepts a dictionary mapping Region names to 1- or 2-element tuple arrays:
    - A single-element tuple containing a state definition dictionary defines state definitions for that region (same format as `makeMachine` state definitions or `subStates`).
    - A two-element tuple can supply an array of `MetaItem`s as its first element (allowing regional attributes such as `on`, `entryHook`, `exitHook`), followed by state definitions as its second element.
  - When all regions reach final states, the parent state's `':childDone:'` event fires (if defined).
    - If final states inside regions return values, the `output` object of `':childDone:'` will contain Region names as keys and returned final values as dictionary entries. Unreturned region final values are omitted.
  - NOTE: The `parallel` API structure may change in future releases.
- `invoke(srcService, config?, ...events, stateDefinition?)`
  - When entering the state, if the state is not `final`, starts the function or machine specified in the `srcService` argument.
    - If `final` is set on the state, `invoke` is ignored.
    - Multiple `invoke` calls can be specified for a single state.
  - The variadic `...events` argument accepts events in the `on(...)` format. You can receive events emitted from the service, or specify handlers for completion and errors.
    - Special event names `':done:'` and `':error:'` are provided by the system for when a service finishes or errors.
      - If a transition occurs out of the state before the service finishes for any reason, the invoked service is stopped. In that case, `':done:'` does not fire.
    - Specifying an event with any other name in `on(...)` lets you watch events emitted by the service and execute handlers in response to them.
    - If `':done:'` events from multiple invoked services trigger parent transition events at the same time, they contend and only the event whose `':done:'` fired first is processed.
  - The `stateDefinition` argument is an array inside which you can define `on(...)`, `entryHook(...)`, `exitHook(...)`, `subState(...)`, and `parallel(...)`.
    - Processing moves into these after the `invoke` finishes and the `':done:'` event fires, and they are treated as the state's definition. When this is defined, you cannot write state definitions outside the `invoke` or inside other `invoke` calls in the same state.
    - Inside this definition, functions can access the `invokeOutput` property. `invokeOutput` stores the output of that `invoke` and can be referenced until exiting that state.
    - **Known issue: Inside the 3rd element of this array, the type of `invokeOutput` cannot be inferred properly. If it becomes `unknown`, change the order of the definitions.**

- Argument `srcService`
  - The `srcService` argument can be a machine or function passed directly, or a service name registered in `services` of `makeMachine`'s `MachineConfig`.
  - When passing a function literal, defining it to take arguments breaks type inference; in that case, wrap the function with `defServiceFn` and specify types on the function's arguments.
  - Service functions receive four arguments (`input: InvocationInput, emit: Emit, listen: Listen, signal: AbortSignal`), and their return value is used as the `output` of the `':done:'` event.
    - However, if the service function returns a function, the `':done:'` event does not fire. That returned function is treated as a cleanup function and runs when exiting that state.
    - Events sent or received via `emit` or `listen` will have types uniquely defined by this function rather than parent events.
    - Four arguments passed to a service function:
      - `input: InvocationInput`
        - The value passed from `config`'s `input`. If `input` is not defined, `CommonArgs` is passed instead, though note that at the type level it is typed as `any` (you can re-specify it using `as` or similar).
      - `emit: (event: EmittableEvent) => void`
        - A function used to communicate from child to parent. Event objects passed to this function can be subscribed to via the `...events` argument.
        - The event types that can be passed here are not the parent's `Event`, but events uniquely defined by this function itself.
          - When using `defServiceFn`, typing the `emit` argument with `Emit<EmittableEvent>` allows the parent machine to recognize and accept the type.
      - `listen: (listener: (event: SendableEvent) => void) => void`
        - Registers a listener function to subscribe to events sent from the parent via `sendTo`.
      - `signal: AbortSignal`
        - An object to internally detect whether this function has already been treated as stopped. When `signal.aborted` is `true`, the function is treated as stopped due to reasons such as exiting the state.
- Argument `config` - An optional configuration object. It can have the following properties:
  - `input?: (args: CommonArgs) => InvocationInput`
    - The return value of this function can be used as the `input` value for `srcService`. It can be of any type.
    - When this is omitted, `CommonArgs` is passed instead for convenience, but TypeScript will not properly infer the passed type, so specify it manually using `as` or similar.
      - NOTE: What is passed when `input` is omitted may change in a future version.
  - `subKey?: string|number`
    - Required when starting multiple instances of the same service name among services registered in `services`. Otherwise, an error occurs.
    - This is because named services are started under that name and cannot be started multiple times under the same name; this option works around that.
    - When specified, the service is started and registered in `snapshot._children` under the key `${serviceName}:${subKey}`.
    - When specified, you must also specify the subkey when sending via `sendTo`.
- Argument `...events`
  - A variadic argument that accepts multiple arguments in the `on(...)` format.
  - Using the `on` function, you can configure handlers hooked to events occurring within that service. In addition to built-in events, you can also hook into events emitted from within that service using `emit`.
  - The built-in event types are as follows:
    - `{type: ':done:', output: unknown}`
      - Emitted when the service finishes normally.
      - `output` is set to the awaited return value when the service is a function, or the return value of the `output` function when the service is a machine.
    - `{type: ':error:', error: unknown}`
      - Emitted when the service terminates abnormally with an error.
- Argument `stateDefinition`
  - An optional array argument inside which you can define `on(...)`, `entryHook(...)`, `exitHook(...)`, `subState(...)`, and `parallel(...)`.
  - When this is defined, `stateDefinition` cannot be defined outside the `invoke` or inside other `invoke` calls in the same state.
  - When this is defined, the machine waits until the `invoke` completes, and the state name is represented with `:PENDING` appended to the end.
    - After the `invoke` completes and the `':done:'` event fires, processing moves into `stateDefinition`, and functions defined here can reference the `invoke` output via the `invokeOutput` property. This can be referenced until exiting this state.
  - Useful when you want to prepare a value to reference only within a specific state, or when you want to obtain a value asynchronously without creating a dedicated state for it.

#### makeMachine > Parameters Passed to Callbacks

Most callback functions receive an object matching `CommonArgs` as their first parameter:

- `CommonArgs`
  - `context`
    - The machine's current context value. If `initContext` is not configured on the machine, it becomes `null`.
    - It is immutable and direct mutation is not allowed. When updating it, do so through the `update` function in `ActionFn`.
      - Objects are recursively frozen with `Object.freeze` to prevent direct assignment. If you want to edit it for `update`, clone it using spread syntax or similar.
  - `c` - Shorthand property for `context`. Provided for convenience.
  - `event` - The event object that triggered the current action execution.
  - `e` - Shorthand property for `event`. Provided for convenience.
  - `input` - Static input data passed during machine runtime creation. Should remain immutable during lifecycle execution.
    - While functions with side effects can technically be passed via `input`, side effects should ideally be dispatched via `emit`.
- `invokeOutput`
    - Valid only within processing inside the `stateDefinition` argument of an `invoke` call. You can reference the output of the `invoke` through this property.
    - Known issue: Inside the 3rd element of `invoke`'s `stateDefinition` array argument, the type of `invokeOutput` cannot be inferred properly. If it becomes `unknown`, change the order of the definitions.

Callback parameters of this form are supplied to:
- `MachineConfig` functions (`output`, `guard`, `actions`, `guards` params, `invoke` input, `final`).

First-argument objects passed to `ActionFn` handlers in `entryHook`, `exitHook`, and `on` contain additional properties:

- `update: (updates: Partial<Context>) => void`
  - Accepts partial context update objects to modify machine context state.
  - Calling `update` does not immediately update `context` within the current execution scope (context context references within the same block retain older values due to immutability).
    - Updated context values become available in subsequent action handlers.
- `emit: (event: EmittableEvent) => void`
  - Emits event objects externally. Distinct from internal `SendableEvent`s received from external senders and handled by state `on` handlers.
    - Define types on `MachineConfig.types.emittable`.
  - Subscribed externally on runtimes via `runtime.onEmitted`.
  - If emitted from invoked services, parent machines can subscribe using `on` handlers inside `invoke`.
- `sendTo: (serviceName: string, subKey?: string|number, event: EventOfService) => void`
  - Dispatches events to active invoked machine or service function targets.
  - Target events must match acceptable send events for machines or registered `listen` handlers for service functions.
  - Can only target services registered in `MachineConfig.services` (cannot target inline literal functions/machines).
    - If `subKey` was specified on `invoke`, it must also be provided to `sendTo`.
- `check`
- `check: (type: string, params?: ParamsValue | ((args: CommonArgs)=>ParamValue)) => boolean`
- `check: (type: {[guardName: string]: ParamsValueOrFn}) => boolean`
  - Evaluates current guard status dynamically when building conditional action chains alongside `enqueue` or `update`.
  - Returns the current boolean outcome for the guard matching `type`.
  - Guards accepting parameters take values via second-argument `params` or object parameter entries.
- `enqueue`
- `enqueue: (type: string, params?: ParamsValue | ((args: CommonArgs)=>ParamValue)) => void`
- `enqueue: (type: {[guardName: string]: ParamsValueOrFn}) => void`
- `enqueue: (fn: (args: {context, c, event, e, input, update, emit, invokeOutput})=>void) => void`
  - Used with `check` to build dynamic execution queues. Enqueued actions do not run immediately; they are scheduled to execute sequentially after exiting the active action function scope.
  - Accepts registered action names, parameterized action configuration objects, or inline action functions.
  - If `update` was called outside or in a preceding action, reference context inside enqueued callback parameters to read updated context states.
  - Calling `enqueue` inside an enqueued action is currently forbidden and throws an error.



### `makeRuntime<M extends AnyMachine>(machine: M, options?: RuntimeOptions): Runtime`

Creates an executable runtime instance for a machine. Creating a runtime does not start the machine automatically; `.start()` must be called to begin execution.

- `RuntimeOptions` - Configuration object with properties:
  - `id?: string` - Runtime ID string used for identification or logging. Defaults to combining machine name and numeric sequence counters.
  - `input?: () => I`
    - Function returning input data passed to machine `input`. Accessible across initializers (`initContext`) and execution callbacks.
    - Intended for static reference data; mutating input state internally is discouraged.


### `runMachine<M extends AnyMachine>(machine: M, options?: RuntimeOptions & { onPreStart?: (runtime: Runtime<M>) => void }): Runtime`

A shorthand function that creates a runtime and returns it in a `.start()`ed state. It accepts an additional `onPreStart` option.

- `onPreStart?` - A hook function executed right before the runtime is started with `.start()`.
  - This is useful for setting up `.onEmitted` or `.subscribe` on the runtime beforehand.


Runtime instances expose the following members:

- `id: string` - Runtime ID.
- `machine: M` - Reference to the underlying machine definition.
- `getSnapshot(): Snapshot` - Returns a snapshot snapshot representing the runtime's current state.
  - Reflects state at the instant of invocation; snapshot state may age over time.
  - Returns an empty object prior to calling `.start()`.
  - Snapshot objects contain:
    - `runtimeId: string` - Unique identifier string for runtime validation.
    - `runtimeStatus: RuntimeStatus` - Current status. See `RuntimeStatus` type.
    - `states: string[]` - Full path strings of active state values. Returns arrays with length > 1 if parallel states are active; otherwise returns a single-element array.
      - State paths prepend leading `/` separators and delimit nested state hierarchies using `/`.
    - `stateValue: string | string[] | undefined` - Convenience helper for non-parallel machines. Returns the first string state path when `states.length === 1`, or `states` array otherwise.
    - `context: PrivateKeyRemovedContext` - Public context data (properties starting with `_` are excluded). It is deeply frozen.
    - `c` - Convenience shorthand property for `context`.
    - `output: O | undefined` - Contains final execution output values when `runtimeStatus === 'done'`; `undefined` otherwise.
    - `error: unknown` - Contains error details if execution halted due to errors; `undefined` otherwise.
    - `_children` - Debugging member. Keyed by service name mapping to running service instances. When `subKey` is present, keys map as `${serviceName}:${subKey}`.
    - `_runtime` - The runtime instance itself that generated this snapshot.
  - Direct shortcut getters exist on `runtime` instances for convenience:
    - `states`, `stateValue`, `context`, `runtimeStatus`, `output`
- `subscribe(onSnapshot: ((current: Snapshot, prev: Snapshot)=>void)|undefined, onError?:(err:unknown)=>void): UnsubscribeFn`
  - Registers snapshot listener callbacks fired whenever snapshot states update. The primary callback listener ignores runtime errors; error handling is delegated to `onError`.
    - When integrating with state stores requiring unified update/error observation (such as React's `useSyncExternalStore`), pass handlers to both parameters:
    ```ts
    const subscribe = useCallback((onStoreChange) => {
      const unsubscribe = rt.subscribe(onStoreChange, onStoreChange)
      return unsubscribe
    }, [rt]);
    const snapshot = useSyncExternalStore(subscribe, () => rt.getSnapshot())
    ```
  - If no error listener handler is registered, runtime errors are thrown as uncaught exceptions.
  - Returns an `UnsubscribeFn` callback to unregister the listener.
  - `onSnapshot` parameters:
    - `current` - Latest updated snapshot instance.
    - `prev` - Previous snapshot instance prior to update.
      - NOTE: The `prev` argument may be deprecated in future releases.
  - `UnsubscribeFn: () => void` - Cancels subscription.
- `start(): this` - Begins machine execution. Sets `runtimeStatus` to `'active'`, enters initial state structures, and enables `send` handling.
- `send(event: SendableEvent | string): this`
  - Dispatches events into the runtime. For simple events without payload fields beyond `type`, string representations can be sent directly instead of event objects. Results are observable via `getSnapshot()` or `subscribe`.
- `stop(): this` - Halts active runtime instances. Stopped runtimes cannot be restarted. Sets `runtimeStatus` to `'stopped'`.
- `onEmitted(emittedEventType: string, handler: (emittedEvent: EmittableEvent) => void): UnsubscribeFn`
  - Registers listeners for internal `EmittableEvent` events dispatched outward from within machines. Ideal for triggering application side-effects.
    - Passing `'*'` to `emittedEventType` subscribes to all emitted event types.
  - `UnsubscribeFn: () => void` - Cancels subscription.



## Differences from XState

| Feature / Behavior | XState | small-state |
| - | - | - |
| Path Delimiter | `.` | `/` |
| Logic ownership | Machine | Runtime |
| Context Updates | `assign` | `update` argument inside action handlers |
| Child to Parent Messaging | `sendParent` | `emit` |
| Parent to Child Messaging | actor id | service name (and optional `subKey`) |
| Peer Actor Messaging | `sendTo` | Not supported (use parent routing instead) |
| Child Emit to External | `emit` | Not supported (route via parent instead) |
| Eventless Transitions | `always` | `on(':always:', ...)` |
| Substate Done Hook | `onDone` | `on(':childDone:', ...)` |
| Invoke Done Hook | `onDone` | `on(':done:', ...)` |
| Invoke Error Hook | `onError` | `on(':error:', ...)` |

- If `initial` state is omitted, the first state in definition order becomes initial active state.
- When a state hierarchy is active, a leaf state is guaranteed to be active.


## Missing Features / Unimplemented Functionality

The following features are not supported:

- `delays`, `after`: Automatic state transitions after specified timeouts
- `syncSnapshot: boolean` child option: Automatically updating parent snapshot whenever child snapshot changes
- `spawn`, `spawnChild`
- `stopChild`
- `raise`
- `tags`
- `.matches()`
- State IDs (Workaround: Use absolute path state target string transitions)
- `reenter` (self-transitions)
- Machine root-level restrictions (the following cannot be declared directly at machine root):
  - `invoke`, `entryHook`, `exitHook`, `parallel`
  - Stateless machines

## TODO

- Replace ArkType parser with custom error parser to provide clear debugging feedback
- Refactor `parallel` interface structure
  - Improve clarity and usability
  - Support nested continuous parallel structures
