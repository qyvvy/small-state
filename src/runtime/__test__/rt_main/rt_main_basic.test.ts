import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, mock, test } from 'bun:test'
import { makeMachine } from '../../../machine/machine'
import { waitFor } from '../../../tools/waitFor'
import { makeRuntime } from '../../Runtime'

describe('rt_main_basic', () => {
  describe('単純な遷移の確認', () => {
    const stoplightMachine = makeMachine(
      {
        types: {
          events: {} as { type: 'timer' } | { type: 'powerOutage' } | { type: 'powerRestored' },
        },
        name: 'stoplight',
      },
      ({ on }) => [
        [on('powerOutage', { to: 'flashingRed' })],
        {
          red: [on('timer', { to: 'green' })],
          green: [on('timer', { to: 'yellow' })],
          yellow: [on('timer', { to: 'red' })],
          flashingRed: [on('powerRestored', { to: 'green' })],
        },
      ],
    )

    test('1: start 前', async () => {
      const stoplightRt = makeRuntime(stoplightMachine)
      expect(stoplightRt.states).toEqual([])
    })

    test('1: start', async () => {
      //const unsubscribe1 = stoplightRt.subscribe(observer1)
      //const unsubscribe2 = stoplightRt.subscribe(observer2)
      const observer = jest.fn()
      const stoplightRt = makeRuntime(stoplightMachine)
      stoplightRt.subscribe(observer)
      expect(observer).toHaveBeenCalledTimes(0)

      stoplightRt.start()
      expect(observer).toHaveBeenCalledTimes(1)

      expect(stoplightRt.states).toEqual(['/red'])
    })

    test('2: send 1', async () => {
      const observer = jest.fn()
      const stoplightRt = makeRuntime(stoplightMachine)
      stoplightRt.subscribe(observer)
      expect(observer).toHaveBeenCalledTimes(0)

      stoplightRt.start()
      expect(observer).toHaveBeenCalledTimes(1)

      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(2)
      expect(stoplightRt.states).toEqual(['/green'])
    })

    test('2: send unknown event', async () => {
      const observer = jest.fn()
      const stoplightRt = makeRuntime(stoplightMachine)
      stoplightRt.subscribe(observer)
      expect(observer).toHaveBeenCalledTimes(0)

      stoplightRt.start()
      expect(observer).toHaveBeenCalledTimes(1)

      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(2)
      expect(stoplightRt.states, 'before').toEqual(['/green'])

      // @ts-expect-error
      stoplightRt.send('unknown event')
      expect(stoplightRt.states, 'after').toEqual(['/green'])
      expect(observer).toHaveBeenCalledTimes(2)
    })

    test('2: send 2', async () => {
      const observer = jest.fn()
      const stoplightRt = makeRuntime(stoplightMachine)
      stoplightRt.subscribe(observer)
      expect(observer).toHaveBeenCalledTimes(0)

      stoplightRt.start()
      expect(observer).toHaveBeenCalledTimes(1)

      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(2)
      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(3)
      expect(stoplightRt.states).toEqual(['/yellow'])
      stoplightRt.send('powerRestored')
      expect(observer).toHaveBeenCalledTimes(3)
      expect(stoplightRt.states).toEqual(['/yellow'])
    })

    test('2: send 3', async () => {
      const observer = jest.fn()
      const stoplightRt = makeRuntime(stoplightMachine)
      stoplightRt.subscribe(observer)
      expect(observer).toHaveBeenCalledTimes(0)

      stoplightRt.start()
      expect(observer).toHaveBeenCalledTimes(1)

      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(2)
      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(3)
      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(4)
      expect(stoplightRt.states).toEqual(['/red'])
    })

    test('2: send powerOutage', async () => {
      const observer = jest.fn()
      const stoplightRt = makeRuntime(stoplightMachine)
      stoplightRt.subscribe(observer)
      expect(observer).toHaveBeenCalledTimes(0)

      stoplightRt.start()
      expect(observer).toHaveBeenCalledTimes(1)

      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(2)
      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(3)
      stoplightRt.send('powerOutage')
      expect(observer).toHaveBeenCalledTimes(4)
      expect(stoplightRt.states).toEqual(['/flashingRed'])
    })

    test('2: send powerOutage and timer', async () => {
      const observer = jest.fn()
      const stoplightRt = makeRuntime(stoplightMachine)
      stoplightRt.subscribe(observer)
      expect(observer).toHaveBeenCalledTimes(0)

      stoplightRt.start()
      expect(observer).toHaveBeenCalledTimes(1)

      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(2)
      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(3)
      stoplightRt.send('powerOutage')
      expect(observer).toHaveBeenCalledTimes(4)
      expect(stoplightRt.states).toEqual(['/flashingRed'])
      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(4)
      expect(stoplightRt.states).toEqual(['/flashingRed'])
    })

    test('2: send powerRestored', async () => {
      const observer = jest.fn()
      const stoplightRt = makeRuntime(stoplightMachine)
      stoplightRt.subscribe(observer)
      expect(observer).toHaveBeenCalledTimes(0)

      stoplightRt.start()
      expect(observer).toHaveBeenCalledTimes(1)

      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(2)
      stoplightRt.send('timer')
      expect(observer).toHaveBeenCalledTimes(3)
      stoplightRt.send('powerOutage')
      expect(observer).toHaveBeenCalledTimes(4)
      stoplightRt.send('powerRestored')
      expect(observer).toHaveBeenCalledTimes(5)
      expect(stoplightRt.states).toEqual(['/green'])
    })
  })

  describe('停止したマシンは動かせない確認', () => {
    const machine = makeMachine(
      {
        name: 'counter',
        initContext: () => ({ count: 0 }),
      },
      ({ on }) => ({
        active: [
          on('inc', { actions: ({ update, c }) => update({ count: c.count + 1 }) }),
          on('finish', { to: 'done' }),
        ],
        done: null,
      }),
    )

    test('0:start 前に send しても何も起こらない', async () => {
      const rt = makeRuntime(machine)
      expect(rt.runtimeStatus).toBe('notStarted')
      expect(rt.stateValue).toBeUndefined()
      rt.send({ type: 'inc' })
      expect(rt.runtimeStatus).toBe('notStarted')
      expect(rt.context.count).toBe(0)
      expect(rt.stateValue).toBeUndefined()
    })

    test('0:stop 後に send しても何も起こらない', async () => {
      const rt = makeRuntime(machine).start()
      rt.stop()
      expect(rt.runtimeStatus).toBe('stopped')
      const snapshotBefore = rt.getSnapshot()
      rt.send({ type: 'inc' })
      expect(rt.getSnapshot()).toBe(snapshotBefore)
      expect(rt.context.count).toBe(0)
      expect(rt.stateValue).toBe('/active')
    })

    test('0:stop したものを 再 start できない', async () => {
      const rt = makeRuntime(machine).start()
      rt.stop()
      expect(rt.runtimeStatus).toBe('stopped')
      rt.start()
      expect(rt.runtimeStatus).toBe('stopped')
    })

    test('0:done 後に send しても何も起こらない', async () => {
      const rt = makeRuntime(machine).start()
      rt.send({ type: 'finish' })
      expect(rt.stateValue).toBe('/done')
      expect(rt.runtimeStatus).toBe('done')
      const snapshotBefore = rt.getSnapshot()
      rt.send({ type: 'inc' })
      expect(rt.getSnapshot()).toBe(snapshotBefore)
      expect(rt.context.count).toBe(0)
      expect(rt.stateValue).toBe('/done')
      expect(rt.runtimeStatus).toBe('done')
    })

    test('0:done したものを 再 start できない', async () => {
      const rt = makeRuntime(machine).start()
      rt.send({ type: 'finish' })
      expect(rt.runtimeStatus).toBe('done')
      rt.start()
      expect(rt.runtimeStatus).toBe('done')
    })
  })

  describe('guard と actins の確認', () => {
    const loginMachine = makeMachine(
      {
        name: 'login',
        types: {
          events: {} as { type: 'LOGIN_FAILED' } | { type: 'LOGIN_SUCCESS' } | { type: 'UNLOCK' },
        },
        initContext: () => ({ failedAttempts: 0 }),
      },
      ({ on }) => ({
        idle: [
          on('LOGIN_FAILED', [
            {
              to: 'locked',
              guard: ({ c }) => c.failedAttempts >= 2,
              actions: ({ update, c }) => update({ failedAttempts: c.failedAttempts + 1 }),
            },
            {
              actions: ({ update, c }) => update({ failedAttempts: c.failedAttempts + 1 }),
            },
          ]),
          on('LOGIN_SUCCESS', { to: 'loggedIn' }),
        ],
        locked: [
          on('UNLOCK', {
            to: 'idle',
            actions: ({ update }) => update({ failedAttempts: 0 }),
          }),
        ],
        loggedIn: null,
      }),
    )

    test('1: 1回目のログイン失敗ではロックされない', async () => {
      const loginRt = makeRuntime(loginMachine).start()
      loginRt.send('LOGIN_FAILED')
      expect(loginRt.states).toEqual(['/idle'])
      expect(loginRt.context.failedAttempts).toBe(1)
    })

    test('2: 2回目のログイン失敗でもロックされない', async () => {
      const loginRt = makeRuntime(loginMachine).start()
      loginRt.send('LOGIN_FAILED')
      loginRt.send('LOGIN_FAILED')
      expect(loginRt.states).toEqual(['/idle'])
      expect(loginRt.context.failedAttempts).toBe(2)
      expect(loginRt.runtimeStatus).toBe('active')
    })

    test('3: 3回目のログイン失敗でロックされる', async () => {
      const loginRt = makeRuntime(loginMachine).start()
      loginRt.send('LOGIN_FAILED')
      loginRt.send('LOGIN_FAILED')
      loginRt.send('LOGIN_FAILED')
      expect(loginRt.states).toEqual(['/locked'])
      expect(loginRt.context.failedAttempts).toBe(3)
      expect(loginRt.runtimeStatus).toBe('active')
    })

    test('4: observer', async () => {
      const observer = jest.fn()
      const loginRt = makeRuntime(loginMachine)
      loginRt.subscribe(observer)
      expect(observer).toHaveBeenCalledTimes(0)

      loginRt.start()
      expect(observer).toHaveBeenCalledTimes(1)
      loginRt.send('LOGIN_FAILED')
      expect(observer).toHaveBeenCalledTimes(2)
      loginRt.send('LOGIN_FAILED')
      expect(observer).toHaveBeenCalledTimes(3)
      loginRt.send('LOGIN_FAILED')
      expect(observer).toHaveBeenCalledTimes(4)

      expect(loginRt.states).toEqual(['/locked'])
      expect(loginRt.context.failedAttempts).toBe(3)

      const mockCalls = observer.mock.calls!
      expect(mockCalls[0]![0]).toEqual({
        runtimeId: expect.stringMatching(/^login:\d+$/),
        states: ['/idle'],
        stateValue: '/idle',
        context: { failedAttempts: 0 },
        c: { failedAttempts: 0 },
        runtimeStatus: 'active',
        output: undefined,
        _children: {},
      })
      expect(mockCalls[0]![1]).toEqual({
        runtimeId: expect.stringMatching(/^login:\d+$/),
        states: [],
        stateValue: undefined,
        context: { failedAttempts: 0 },
        c: { failedAttempts: 0 },
        runtimeStatus: 'notStarted',
        output: undefined,
        _children: {},
      })

      expect(mockCalls[1]![0]).toEqual({
        runtimeId: expect.stringMatching(/^login:\d+$/),
        states: ['/idle'],
        stateValue: '/idle',
        context: { failedAttempts: 1 },
        c: { failedAttempts: 1 },
        runtimeStatus: 'active',
        output: undefined,
        _children: {},
      })
      // states と context は変更があるときだけ別の実体になる
      expect(mockCalls[1]![0].states).toBe(mockCalls[1]![1].states)
      expect(mockCalls[1]![0].context).not.toBe(mockCalls[1]![1].context)

      expect(mockCalls[2]![0]).toEqual({
        runtimeId: expect.stringMatching(/^login:\d+$/),
        states: ['/idle'],
        stateValue: '/idle',
        context: { failedAttempts: 2 },
        c: { failedAttempts: 2 },
        runtimeStatus: 'active',
        output: undefined,
        _children: {},
      })
      expect(mockCalls[2]![0].states).toBe(mockCalls[2]![1].states)
      expect(mockCalls[2]![0].context).not.toBe(mockCalls[2]![1].context)

      expect(mockCalls[3]![0]).toEqual({
        runtimeId: expect.stringMatching(/^login:\d+$/),
        states: ['/locked'],
        stateValue: '/locked',
        context: { failedAttempts: 3 },
        c: { failedAttempts: 3 },
        runtimeStatus: 'active',
        output: undefined,
        _children: {},
      })
      expect(mockCalls[3]![0].states).not.toBe(mockCalls[3]![1].states)
      expect(mockCalls[3]![0].context).not.toBe(mockCalls[3]![1].context)
    })
  })

  describe('entry と exit と always', () => {
    const orderMachine = makeMachine(
      {
        types: { input: {} as { stock: number }, events: {} as { type: 'CONFIRM' } },
        name: 'order',
        initContext: (input) => ({
          stock: input.stock,
          trace: [] as string[],
        }),
      },
      ({ on, entryHook, exitHook }) => ({
        pending: [on('CONFIRM', { to: 'checking' })],
        checking: [
          entryHook(({ update, c }) => update({ trace: [...c.trace, 'checking.entry'] })),
          exitHook(({ update, c }) => update({ trace: [...c.trace, 'checking.exit'] })),
          on(':always:', [{ to: 'shipping', guard: ({ c }) => c.stock > 0 }, { to: 'outOfStock' }]),
        ],
        shipping: [entryHook(({ update, c }) => update({ trace: [...c.trace, 'shipping.entry'] }))],
        outOfStock: [entryHook(({ update, c }) => update({ trace: [...c.trace, 'outOfStock.entry'] }))],
      }),
    )

    test('1:在庫がある場合、checking の entry → always → exit → shipping の entry が実行される', async () => {
      const orderRt = makeRuntime(orderMachine, { input: () => ({ stock: 1 }) }).start()
      expect(orderRt.stateValue).toBe('/pending')
      orderRt.send('CONFIRM')
      expect(orderRt.stateValue).toBe('/shipping')
      expect(orderRt.context.trace).toEqual(['checking.entry', 'checking.exit', 'shipping.entry'])
    })

    test('2:在庫がない場合、outOfStock に遷移する', async () => {
      const orderRt = makeRuntime(orderMachine, { input: () => ({ stock: 0 }) }).start()
      expect(orderRt.stateValue).toBe('/pending')
      orderRt.send('CONFIRM')
      expect(orderRt.stateValue).toBe('/outOfStock')
      expect(orderRt.context.trace).toEqual(['checking.entry', 'checking.exit', 'outOfStock.entry'])
    })
  })

  describe('always の連鎖', () => {
    const orderMachine = makeMachine(
      {
        types: { input: {} as { isValid: boolean } },
        name: 'order',
        initContext: ({ isValid }) => ({ isValid, trace: [] as string[] }),
      },
      ({ on, entryHook, exitHook }) => ({
        idle: [on('START', { to: 'checking' })],
        checking: [
          entryHook(({ c, update }) => update({ trace: [...c.trace, 'checking.entry'] })),
          on(':always:', [
            {
              to: 'processing',
              guard: ({ c }) => c.isValid,
              actions: ({ c, update }) => update({ trace: [...c.trace, 'checking.always'] }),
            },
            { to: 'invalid' },
          ]),
          exitHook(({ c, update }) => update({ trace: [...c.trace, 'checking.exit'] })),
        ],
        invalid: null,
        processing: [
          entryHook(({ c, update }) => update({ trace: [...c.trace, 'processing.entry'] })),
          on(':always:', {
            to: 'completed',
            actions: ({ c, update }) => update({ trace: [...c.trace, 'processing.always'] }),
          }),
          exitHook(({ c, update }) => update({ trace: [...c.trace, 'processing.exit'] })),
        ],
        completed: [{ final: true }, entryHook(({ c, update }) => update({ trace: [...c.trace, 'completed.entry'] }))],
      }),
    )

    test('1:always による遷移が連鎖して completed まで到達する', async () => {
      const runtime = makeRuntime(orderMachine, { input: () => ({ isValid: true }) }).start()
      runtime.send({ type: 'START' })
      expect(runtime.stateValue).toBe('/completed')
      expect(runtime.context.trace).toEqual([
        'checking.entry',
        'checking.always',
        'checking.exit',
        'processing.entry',
        'processing.always',
        'processing.exit',
        'completed.entry',
      ])
      expect(runtime.runtimeStatus).toBe('done')
    })

    test('2:isValid が false だと checking から invalid に飛ぶ', async () => {
      const runtime = makeRuntime(orderMachine, { input: () => ({ isValid: false }) }).start()
      runtime.send({ type: 'START' })
      expect(runtime.stateValue).toBe('/invalid')
      expect(runtime.runtimeStatus).toBe('done')
    })
  })

  describe('event arguments', () => {
    const g1 = jest.fn((x: any) => true)
    const g2 = jest.fn((x: any) => true)
    const g3 = jest.fn((x: any) => true)
    const g4 = jest.fn((x: any) => true)
    const fn1 = jest.fn()
    const fn2 = jest.fn()
    const fn3 = jest.fn()
    const fn4 = jest.fn()
    const final1 = jest.fn((x: any) => 'FINAL1')
    const final2 = jest.fn((x: any) => 'FINAL2')
    beforeEach(() => {
      jest.clearAllMocks()
    })

    const machine = makeMachine({
    }, ({ on, invoke, subStates }) => ({
      state1: [invoke(() => 123, on(':done:', { to: 'state2', guard: g1, actions: fn1 }))],
      state2: [on(':always:', { actions: fn2, guard: g2, to: 'state3' })],
      state3: [
        subStates({
          sub1: [on('go', { to: 'sub2', guard: g3, actions: fn3 })],
          sub2: [{ final: final1 }],
        }),
        on(':childDone:', { to: 'state4', guard: g4, actions: fn4 })
      ],
      state4: [{ final: final2 }]
    }))

    test('0:ビルトインイベントの際だけ一時的にビルトインイベントが使われ、それを抜けると再びトリガーイベントが与えられる', async () => {
      const rt = makeRuntime(machine).start()
      await waitFor(rt, (ss) => ss.stateValue === '/state3/sub1')
      expect(g1.mock.calls[0]?.[0]?.event).toEqual({ type: ':done:', output: 123 })
      expect(fn1.mock.calls[0]?.[0].event).toEqual({ type: ':done:', output: 123 })

      expect(g2.mock.calls[0]?.[0]?.event).toEqual({ type: ':init:' })
      expect(fn2.mock.calls[0]?.[0].event).toEqual({ type: ':init:' })

      rt.send({ type: 'go' })
      expect(rt.runtimeStatus).toEqual('done')

      expect(g3.mock.calls[0]?.[0]?.event).toEqual({ type: 'go' })
      expect(fn3.mock.calls[0]?.[0].event).toEqual({ type: 'go' })

      expect(final1.mock.calls[0]?.[0].event).toEqual({ type: 'go' })

      expect(g4.mock.calls[0]?.[0]?.event).toEqual({ type: ':childDone:', output: 'FINAL1' })
      expect(fn4.mock.calls[0]?.[0].event).toEqual({ type: ':childDone:', output: 'FINAL1' })

      expect(final2.mock.calls[0]?.[0].event).toEqual({ type: 'go' })
    })
  })
})
