import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, expectTypeOf, jest, test } from 'bun:test'

import { splitStPath } from "../utils";

describe('shared_utils', () => {
  beforeAll(async () => { })

  describe('splitStPath', () => {
    test('0:', async () => {
      expect(splitStPath('/a/b/c')).toEqual(['a', 'b', 'c'])
    })
    test('0:仮想の遷移先', async () => {
      expect(splitStPath('/a/b/:resolved:/')).toEqual(['a', 'b/:resolved:/'])
    })
  })

})
