/**
 * Paint a greyscale ice pattern: feathery crystals over soft rime. The lens shader decides where it shows.
 * It takes a third of a second in all, so it stops for breath after every crystal.
 */
export function* paintFrost(canvas: HTMLCanvasElement): Generator<void, void> {
  const size = (canvas.width = canvas.height = 1024);
  const g = canvas.getContext('2d')!;
  g.fillStyle = '#1c1c1c';
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < 500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 10 + Math.random() * 60;
    const rime = g.createRadialGradient(x, y, 0, x, y, r);
    rime.addColorStop(0, `rgba(255,255,255,${0.03 + Math.random() * 0.07})`);
    rime.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rime;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  yield;
  g.lineCap = 'round';
  const feather = (x: number, y: number, angle: number, len: number, depth: number) => {
    const steps = 9;
    let px = x;
    let py = y;
    let a = angle;
    for (let i = 1; i <= steps; i++) {
      a += (Math.random() - 0.5) * 0.12;
      const nx = px + (Math.cos(a) * len) / steps;
      const ny = py + (Math.sin(a) * len) / steps;
      g.strokeStyle = `rgba(255,255,255,${(0.2 + depth * 0.17) * (1.15 - i / steps)})`;
      g.lineWidth = depth * (1.4 - i / steps);
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(nx, ny);
      g.stroke();
      if (depth > 1) for (const side of [-1, 1]) feather(nx, ny, a + side * 0.95, len * 0.34 * (1.1 - i / steps), depth - 1);
      px = nx;
      py = ny;
    }
  };
  for (let i = 0; i < 70; i++) {
    const side = i % 4;
    const t = Math.random() * size;
    const [x, y] = side === 0 ? [t, 0] : side === 1 ? [size, t] : side === 2 ? [t, size] : [0, t];
    feather(x, y, Math.atan2(size / 2 - y, size / 2 - x) + (Math.random() - 0.5), 130 + Math.random() * 240, 3);
    yield;
  }
}
