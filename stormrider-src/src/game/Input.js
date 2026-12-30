const MAP = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right', Space: 'brake', ShiftLeft: 'boost', ShiftRight: 'boost',
};

/** Keyboard, touch and gamepad, merged into one control state. */
export class Input {
  constructor(onAction) {
    this.keys = {};
    this.touch = {};
    this.state = { throttle: 0, steer: 0, handbrake: false, boost: false };
    this.active = false;
    this.down = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = MAP[e.code];
      if (k) {
        this.keys[k] = true;
        if (this.active) e.preventDefault();
      } else if (!e.repeat) onAction(e.code);
    };
    this.up = (e) => { const k = MAP[e.code]; if (k) this.keys[k] = false; };
    this.blur = () => { this.keys = {}; this.touch = {}; onAction('Blur'); };
    addEventListener('keydown', this.down);
    addEventListener('keyup', this.up);
    addEventListener('blur', this.blur);
  }

  read() {
    const on = (k) => !!(this.keys[k] || this.touch[k]);
    const s = this.state;
    s.throttle = (on('up') ? 1 : 0) - (on('down') ? 1 : 0);
    s.steer = (on('left') ? 1 : 0) - (on('right') ? 1 : 0);
    s.handbrake = on('brake');
    s.boost = on('boost');
    const pad = navigator.getGamepads && [...navigator.getGamepads()].find((p) => p && p.connected && p.mapping === 'standard');
    if (pad) {
      const x = pad.axes[0];
      if (Math.abs(x) > 0.12) s.steer = -Math.sign(x) * ((Math.abs(x) - 0.12) / 0.88) ** 1.4;
      const t = pad.buttons[7].value - pad.buttons[6].value;
      if (Math.abs(t) > 0.05) s.throttle = t;
      s.boost = s.boost || pad.buttons[0].pressed;
      s.handbrake = s.handbrake || pad.buttons[1].pressed;
    }
    return s;
  }

  dispose() {
    removeEventListener('keydown', this.down);
    removeEventListener('keyup', this.up);
    removeEventListener('blur', this.blur);
  }
}
