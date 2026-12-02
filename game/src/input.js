// Emberline Circuit — keyboard and mouse.
// One object owns every device: the held keys, the edge-triggered presses
// (a key that fires once per press, for menus and restarts), and the mouse
// clicks translated into canvas coordinates.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.held = new Set();
    this.pressed = new Set(); // edge-triggered: consumed by the game each frame
    this.mouse = { x: 0, y: 0, clicked: false, down: false };
    this.onFirstGesture = null;

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) this.pressed.add(e.code);
      this.held.add(e.code);
      if (this.onFirstGesture) {
        const fn = this.onFirstGesture;
        this.onFirstGesture = null;
        fn();
      }
    });
    window.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
    });
    window.addEventListener('blur', () => {
      this.held.clear();
    });

    canvas.addEventListener('pointerdown', (e) => {
      const rect = canvas.getBoundingClientRect();
      const sx = canvas.width / rect.width;
      const sy = canvas.height / rect.height;
      this.mouse.x = (e.clientX - rect.left) * sx;
      this.mouse.y = (e.clientY - rect.top) * sy;
      this.mouse.down = true;
      this.mouse.clicked = true;
      if (this.onFirstGesture) {
        const fn = this.onFirstGesture;
        this.onFirstGesture = null;
        fn();
      }
    });
    window.addEventListener('pointerup', () => {
      this.mouse.down = false;
    });
  }

  // Driving state for this frame: throttle / brake / steer / handbrake.
  drive() {
    const up = this.held.has('ArrowUp') || this.held.has('KeyW');
    const down = this.held.has('ArrowDown') || this.held.has('KeyS');
    const left = this.held.has('ArrowLeft') || this.held.has('KeyA');
    const right = this.held.has('ArrowRight') || this.held.has('KeyD');
    return {
      throttle: up ? 1 : 0,
      brake: down ? 1 : 0,
      steer: (left ? -1 : 0) + (right ? 1 : 0),
      handbrake: this.held.has('Space'),
    };
  }

  // True once, on the frame the key went down. The game calls this for
  // menu keys, pause, restart and mute. Drive keys are read from `held`
  // instead, so holding them keeps working across frames.
  wasPressed(code) {
    return this.pressed.has(code);
  }

  // True once, on the frame the mouse went down inside the rectangle.
  clickedIn(rect) {
    return (
      this.mouse.clicked &&
      this.mouse.x >= rect.x &&
      this.mouse.x <= rect.x + rect.w &&
      this.mouse.y >= rect.y &&
      this.mouse.y <= rect.y + rect.h
    );
  }

  // End of frame: forget the edges, keep the holds.
  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
  }
}
