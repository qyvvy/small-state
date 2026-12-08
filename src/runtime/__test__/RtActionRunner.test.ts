import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, mock, test } from 'bun:test'
import { RtActionRunner } from "../RtActionRunner";

describe('RtActionRunner', () => {
  describe('1: check/enqueue, emit, update', () => {
    let mockFn1: jest.Mock
    beforeEach(() => {
      mockFn1 = jest.fn()
    })

    let actionRunner: RtActionRunner<any, any, any,
      { type: 'emittedFoo' },
      { guardFalse: unknown; guardFoo: { value: number } }, { inc: unknown },
      any, { type: 'eventFoo'; value: number }>
    const context = { name: '', count: 0, flag: false as boolean }
    beforeEach(async () => {
      actionRunner = new RtActionRunner(
        { type: 'eventFoo', value: 5 },
        context,
        null,
        { guardFalse: () => false, guardFoo: (_, { value }: { value: number }) => value > 5 },
        {
          inc: ({ c, update }) => update({ count: c.count + 1 }),
        },
        { id: '', emit: (emitted) => mockFn1(emitted), children: {}, enqueueEvent: () => null, ivkOutputs: {} },
      )
    })

    test('check', async () => {
      actionRunner.tapInvokeOutput(undefined)
      actionRunner.execAction(({ check }) => {
        expect(check('guardFalse')).toBe(false)
        expect(check('guardFoo', { value: 5 })).toBe(false)
        expect(check('guardFoo', { value: 6 })).toBe(true)
        expect(
          check('guardFoo', ({ c, e }) => {
            expect(c).toEqual({
              name: '',
              count: 0,
              flag: false,
            })
            expect(e).toEqual({ type: 'eventFoo', value: 5 })
            return { value: e.value }
          }),
        ).toBe(false)
      })
      actionRunner.untapInvokeOutput()

      expect(actionRunner.context, 'context 同一性確認').toBe(context)
    })

    test('emit', async () => {
      actionRunner.tapInvokeOutput(undefined)
      actionRunner.execAction(({ emit }) => {
        emit({ type: 'emittedFoo' })
      })
      actionRunner.untapInvokeOutput()

      expect(mockFn1).toHaveBeenCalledTimes(1)
      expect(mockFn1.mock.calls[0]).toEqual([{ type: 'emittedFoo' }])

      expect(actionRunner.context, 'context 同一性確認').toBe(context)
    })

    test('update 1', async () => {
      actionRunner.tapInvokeOutput(undefined)
      actionRunner.execAction(({ c, update }) => {
        expect(c).toEqual({
          name: '',
          count: 0,
          flag: false,
        })
        update({ name: 'ken' })
        update({ flag: true })
        expect(c).toEqual({
          name: '',
          count: 0,
          flag: false,
        })
      })
      actionRunner.execAction('inc')
      actionRunner.execAction('inc')
      actionRunner.untapInvokeOutput()

      expect(actionRunner.context).toEqual({
        name: 'ken',
        count: 2,
        flag: true,
      })

      expect(actionRunner.context, 'context 非同一性確認').not.toBe(context)
    })

    test('update 2', async () => {
      actionRunner.tapInvokeOutput(undefined)
      actionRunner.execAction(({ c, check, enqueue, update }) => {
        expect(c, '初期状態').toEqual({
          name: '',
          count: 0,
          flag: false,
        })

        enqueue(({ c }) => {
          expect(c, 'processQueue 開始時').toEqual({
            name: '',
            count: 10,
            flag: true,
          })
        })
        enqueue('inc')
        enqueue(({ c, update }) => {
          expect(c).toEqual({
            name: '',
            count: 11,
            flag: true,
          })
          update({ name: 'emi' })
        })

        update({ count: 10, flag: true })
      })
      actionRunner.processQueue()
      actionRunner.untapInvokeOutput()

      expect(actionRunner.context).toEqual({
        name: 'emi',
        count: 11,
        flag: true,
      })

      expect(actionRunner.context, 'context 非同一性確認').not.toBe(context)
    })
  })

})
