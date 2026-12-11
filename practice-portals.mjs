// Portal limbs share an original hooked silhouette across Training moves.
const tau = Math.PI * 2;

/** Bind the shadow arm to the canvas used for the boss and Ranger. */
export function createPortalArms(ctx, { line, mix }) {
  /** Paint a solid fist with a row of knuckles and a tucked thumb. */
  function drawFist() {
    ctx.beginPath();
    ctx.moveTo(-10, -11);
    ctx.quadraticCurveTo(-5, -17, 3, -17);
    ctx.lineTo(19, -17);
    ctx.quadraticCurveTo(27, -16, 27, -8);
    ctx.lineTo(27, 7);
    ctx.quadraticCurveTo(25, 16, 16, 17);
    ctx.lineTo(5, 17);
    ctx.quadraticCurveTo(-5, 15, -10, 10);
    ctx.closePath();
    ctx.fillStyle = '#331945';
    ctx.fill();
    ctx.strokeStyle = '#ce8ff3';
    ctx.stroke();
    for (const y of [-9, -1, 7]) line([[17,y],[26,y]], '#bc85db', 1.3);
    ctx.beginPath();
    ctx.moveTo(-7, 9);
    ctx.quadraticCurveTo(2, 14, 10, 9);
    ctx.quadraticCurveTo(14, 5, 8, 1);
    ctx.strokeStyle = '#bc85db';
    ctx.stroke();
    line([[3,-13],[17,-13]], '#f4c1ff90', 1.5);
  }

  /** Open a narrow rift and draw a curling shadow arm towards its target. */
  function shadowArm(origin, tip, scale, opening = 1, grip = 0, fist = false, wristBend = 0) {
    const progress = Math.max(0, Math.min(1, opening));
    if (progress === 0) return;

    const dx = tip[0] - origin[0];
    const dy = tip[1] - origin[1];
    const reach = Math.hypot(dx, dy);
    ctx.save();
    ctx.translate(...origin);
    ctx.rotate(Math.atan2(dy, dx));
    ctx.scale(scale, scale);

    const radius = 22 * progress;
    ctx.beginPath();
    ctx.ellipse(0, 0, .44 * radius, radius, 0, 0, tau);
    ctx.fillStyle = '#100b20';
    ctx.fill();
    ctx.strokeStyle = '#9765d7';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(1, 0, .31 * radius, .78 * radius, 0, -.52 * Math.PI, .52 * Math.PI);
    ctx.strokeStyle = '#e8b1ff';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const length = reach / scale * progress;
    if (length > 4) {
      const bend = Math.min(11, length * .16);
      ctx.beginPath();
      ctx.moveTo(2, -6);
      ctx.bezierCurveTo(length * .22, -bend - 7, length * .56, -bend - 5, length, -11);
      ctx.lineTo(length, 11);
      ctx.bezierCurveTo(length * .58, 3 - bend, length * .23, 2 - bend, 2, 6);
      ctx.closePath();
      ctx.fillStyle = '#241335';
      ctx.fill();
      ctx.strokeStyle = '#ad73df';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.translate(length, 0);
      if (wristBend) {
        ctx.beginPath();
        ctx.arc(0, 0, 11, 0, tau);
        ctx.fillStyle = '#331945';
        ctx.fill();
        ctx.stroke();
        ctx.rotate(wristBend);
      }
      if (fist) {
        drawFist();
        ctx.restore();
        return;
      }
      const curl = mix(1, 10, grip);
      ctx.beginPath();
      ctx.moveTo(-9, -11);
      ctx.quadraticCurveTo(4, -16, 16, -23);
      ctx.quadraticCurveTo(23, -25, 27 - curl, -17 + curl);
      ctx.quadraticCurveTo(19, -19 + curl, 13, -8);
      ctx.quadraticCurveTo(27, -11, 31 - curl, 1 + curl);
      ctx.quadraticCurveTo(22, -4 + curl, 13, 3);
      ctx.quadraticCurveTo(24, 8, 21 - curl, 19);
      ctx.quadraticCurveTo(14, 12 + curl, 4, 12);
      ctx.quadraticCurveTo(-5, 16, -10, 9);
      ctx.closePath();
      ctx.fillStyle = '#331945';
      ctx.fill();
      ctx.strokeStyle = '#ce8ff3';
      ctx.stroke();
      line([[-4, -8], [3, -10], [11, -14]], '#f4c1ff90', 1.5);
    }
    ctx.restore();
  }

  return shadowArm;
}
