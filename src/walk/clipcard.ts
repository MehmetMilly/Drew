// The last page of a clip: who that was and how far they got, on a sheet of paper, with the name
// of the game. Drawn in 720 x 1280 units.
import type { Pt } from './codec';
import { portrait } from './portrait';

export interface CardText {
  star: { name: string; strokes: Pt[][]; color: number; scars?: [number, number][] } | null;
  title: string;
  sub: string;
  /** the number everybody compares */
  big: string;
  /** the question at the very end */
  ask?: string;
  /** the message that goes with the file */
  share: string;
}

const INK = '#1B1B1F';

export function drawCard(t: CardText): (g: CanvasRenderingContext2D, u: number) => void {
  const pic = t.star && portrait('clip' + t.star.name + t.star.strokes.length, t.star, 420, 'joy', 1, 3);
  const line = (g: CanvasRenderingContext2D, s: string, y: number, size: number, font: string, max: number) => {
    g.font = `${size}px ${font}`;
    const w = g.measureText(s).width;
    if (w > max) g.font = `${Math.floor((size * max) / w)}px ${font}`;
    g.fillText(s, 360, y);
  };
  return (g, u) => {
    const e = 1 - Math.pow(1 - Math.min(1, u / 0.28), 3);
    g.fillStyle = '#F2C230';
    g.fillRect(0, 0, 720, 1280);
    g.save();
    g.translate(360, 640 + (1 - e) * 900);
    g.rotate(-0.025 + (1 - e) * 0.2);
    g.translate(-360, -640);
    g.fillStyle = '#FFFDF6';
    g.strokeStyle = INK;
    g.lineWidth = 9;
    g.beginPath();
    g.roundRect(50, 130, 620, 900, 46);
    g.fill();
    g.stroke();
    const hop = Math.abs(Math.sin(Math.max(0, u - 0.25) * 7)) * 26 * Math.max(0, 1 - Math.max(0, u - 0.25));
    if (pic) g.drawImage(pic, 360 - 210, 190 - hop, 420, 420);
    g.beginPath();
    g.moveTo(130, 612);
    g.lineTo(590, 608);
    g.stroke();
    g.fillStyle = INK;
    g.textAlign = 'center';
    line(g, t.title, 720, 104, '"Gochi Hand", cursive', 540);
    line(g, t.sub, 782, 46, '"Patrick Hand", sans-serif', 540);
    line(g, t.big, 948, 150, '"Gochi Hand", cursive', 540);
    g.restore();
    g.textAlign = 'center';
    g.fillStyle = INK;
    line(g, 'Drew', 1168, 120, '"Gochi Hand", cursive', 540);
    line(g, t.ask ?? 'everything you draw comes alive', 1222, t.ask ? 50 : 36, '"Patrick Hand", sans-serif', 600);
  };
}
