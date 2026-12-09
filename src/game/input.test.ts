// @vitest-environment jsdom
import { describe, expect, test } from 'vitest'
import { NO_TOUCH, createKeyboard, stickAxes } from './input'

const key = (type: 'keydown' | 'keyup', code: string) => window.dispatchEvent(new KeyboardEvent(type, { code }))

describe('D1 步行（鍵盤）', () => {
  test('[D1-1] 按住的方向鍵與 Shift 轉成移動軸；每幀讀取沿用同一個物件', () => {
    const keyboard = createKeyboard()
    const detach = keyboard.attach(window, () => undefined)
    const first = keyboard.axes()
    expect(first).toEqual({ forward: 0, right: 0, run: false, handbrake: false })

    key('keydown', 'KeyW')
    key('keydown', 'KeyA')
    key('keydown', 'ShiftLeft')
    expect(keyboard.axes()).toBe(first)
    expect(keyboard.axes()).toEqual({ forward: 1, right: -1, run: true, handbrake: false })

    key('keyup', 'KeyW')
    key('keydown', 'ArrowDown')
    expect(keyboard.axes()).toEqual({ forward: -1, right: -1, run: true, handbrake: false })

    window.dispatchEvent(new Event('blur'))
    expect(keyboard.axes()).toEqual({ forward: 0, right: 0, run: false, handbrake: false })

    key('keydown', 'Space')
    detach()
    expect(keyboard.axes()).toEqual({ forward: 0, right: 0, run: false, handbrake: false })
    expect(keyboard.axes()).toBe(first)
  })
})

describe('D8 觸控操作', () => {
  test('[D8-1] 搖桿位移轉成移動軸：死區內不動、往上為前進、推到底才跑步', () => {
    expect(stickAxes(5, 5, 56)).toEqual({ forward: 0, right: 0, run: false })
    const up = stickAxes(0, -28, 56)
    expect(up.forward).toBeCloseTo(0.5)
    expect(up.right).toBeCloseTo(0)
    expect(up.run).toBe(false)
    const far = stickAxes(200, 0, 56)
    expect(far.right).toBeCloseTo(1)
    expect(far.run).toBe(true)
    const diag = stickAxes(-100, 100, 56)
    expect(Math.hypot(diag.forward, diag.right)).toBeCloseTo(1)
    expect(diag.forward).toBeLessThan(0)
    expect(diag.right).toBeLessThan(0)
  })

  test('[D8-2] 觸控的軸與鍵盤相加後限制在 -1..1，失去焦點時一起清掉', () => {
    const keyboard = createKeyboard()
    const detach = keyboard.attach(window, () => undefined)
    keyboard.setTouch({ forward: 0.6, right: -0.4, run: false, handbrake: false })
    expect(keyboard.axes()).toEqual({ forward: 0.6, right: -0.4, run: false, handbrake: false })

    key('keydown', 'KeyW')
    key('keydown', 'KeyD')
    expect(keyboard.axes().forward).toBe(1)
    expect(keyboard.axes().right).toBeCloseTo(0.6)

    keyboard.setTouch({ ...NO_TOUCH, handbrake: true })
    expect(keyboard.axes().handbrake).toBe(true)

    window.dispatchEvent(new Event('blur'))
    expect(keyboard.axes()).toEqual({ forward: 0, right: 0, run: false, handbrake: false })
    detach()
  })
})
