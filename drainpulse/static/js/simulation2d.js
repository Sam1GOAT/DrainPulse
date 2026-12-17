/**
 * DrainPulse 2D Live Drainage Channel Simulation Renderer
 * Draws dynamic water levels, animated surface waves, flow particles,
 * channel restrictions/blockages, sensor probes, and threshold lines.
 */

class DrainageChannelRenderer {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
    this.particles = [];
    this.phase = 0;

    this.state = {
      upstream: 28,
      downstream: 26,
      inflow: 14.5,
      outflow: 14.3,
      restriction: 0,
      warningCm: 70,
      criticalCm: 85,
      maxCm: 100,
      condition: 'Normal Drainage',
      severity: 'normal',
      mode: 'normal',
    };

    for (let i = 0; i < 95; i++) {
      this.particles.push({
        x: Math.random(),
        yNorm: Math.random(),
        r: 1.5 + Math.random() * 2.2,
        alpha: 0.35 + Math.random() * 0.55,
      });
    }
  }

  updateState(newState) {
    Object.assign(this.state, newState);
  }

  draw() {
    if (!this.ctx || !this.canvas) return;
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    this.phase += 0.06;

    ctx.clearRect(0, 0, W, H);

    // 1. Dark Blueprint Grid
    ctx.fillStyle = '#060b14';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.06)';
    ctx.lineWidth = 1;
    for (let gx = 0; gx < W; gx += 40) {
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, H); ctx.stroke();
    }
    for (let gy = 0; gy < H; gy += 40) {
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(W, gy); ctx.stroke();
    }

    // Channel Geometry
    const chLeft = 90;
    const chRight = W - 90;
    const chTop = 78;
    const chBottom = H - 52;
    const chHeight = chBottom - chTop;
    const chWidth = chRight - chLeft;
    const midX = chLeft + chWidth * 0.52;

    const upRatio = Math.min(1, Math.max(0.02, this.state.upstream / this.state.maxCm));
    const dnRatio = Math.min(1, Math.max(0.02, this.state.downstream / this.state.maxCm));
    const upY = chBottom - upRatio * chHeight;
    const dnY = chBottom - dnRatio * chHeight;

    // 2. Water Body (Smooth Gradient & Surface Wave)
    let waterTopColor = 'rgba(6, 182, 212, 0.55)';
    let waterBotColor = 'rgba(14, 116, 144, 0.85)';
    let waveStroke = '#38bdf8';

    if (this.state.severity === 'warning') {
      waterTopColor = 'rgba(245, 158, 11, 0.48)';
      waterBotColor = 'rgba(180, 83, 9, 0.82)';
      waveStroke = '#fbbf24';
    } else if (this.state.severity === 'critical') {
      waterTopColor = 'rgba(244, 63, 94, 0.52)';
      waterBotColor = 'rgba(159, 18, 57, 0.85)';
      waveStroke = '#fb7185';
    }

    const waterGrad = ctx.createLinearGradient(0, chTop, 0, chBottom);
    waterGrad.addColorStop(0, waterTopColor);
    waterGrad.addColorStop(1, waterBotColor);

    ctx.beginPath();
    ctx.moveTo(chLeft, chBottom);
    ctx.lineTo(chLeft, upY);

    const steps = 60;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = chLeft + t * chWidth;
      // Smooth step transition across the restriction midpoint
      const blend = 1 / (1 + Math.exp(-(t - 0.52) * 16));
      const baseSurfaceY = upY * (1 - blend) + dnY * blend;
      const amp = 2.0 + (this.state.inflow / 40) * 3.2;
      const wave = Math.sin(this.phase * 1.5 + t * 14) * amp;
      ctx.lineTo(x, baseSurfaceY + wave);
    }

    ctx.lineTo(chRight, chBottom);
    ctx.closePath();
    ctx.fillStyle = waterGrad;
    ctx.fill();

    // Water Surface Highlight Line
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = chLeft + t * chWidth;
      const blend = 1 / (1 + Math.exp(-(t - 0.52) * 16));
      const baseSurfaceY = upY * (1 - blend) + dnY * blend;
      const amp = 2.0 + (this.state.inflow / 40) * 3.2;
      const wave = Math.sin(this.phase * 1.5 + t * 14) * amp;
      if (i === 0) ctx.moveTo(x, baseSurfaceY + wave);
      else ctx.lineTo(x, baseSurfaceY + wave);
    }
    ctx.strokeStyle = waveStroke;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // 3. Flow Particles inside water
    const restNorm = this.state.restriction / 100;
    for (const p of this.particles) {
      const speedUp = 0.002 + (this.state.inflow / 45) * 0.006;
      const speedDn = 0.002 + (this.state.outflow / 45) * 0.006;
      const speed = p.x < 0.52 ? speedUp : speedDn;
      p.x += speed;
      if (p.x > 1) p.x = 0;

      const px = chLeft + p.x * chWidth;
      const blend = 1 / (1 + Math.exp(-(p.x - 0.52) * 16));
      const surfY = upY * (1 - blend) + dnY * blend;
      const py = surfY + 8 + p.yNorm * Math.max(8, chBottom - surfY - 12);

      // Avoid drawing particles inside the blockage mound
      if (restNorm > 0.05 && Math.abs(p.x - 0.52) < 0.06) {
        const moundHeight = restNorm * chHeight * 0.78;
        if (py > chBottom - moundHeight) continue;
      }

      ctx.beginPath();
      ctx.arc(px, py, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(224, 242, 254, ${p.alpha})`;
      ctx.fill();
    }

    // 4. Channel Restriction / Blockage Mound
    if (this.state.restriction > 2) {
      const moundH = (this.state.restriction / 100) * chHeight * 0.78;
      const moundW = 76;
      ctx.beginPath();
      ctx.moveTo(midX - moundW, chBottom);
      ctx.quadraticCurveTo(midX, chBottom - moundH * 1.35, midX + moundW, chBottom);
      ctx.closePath();

      const blockGrad = ctx.createLinearGradient(0, chBottom - moundH, 0, chBottom);
      blockGrad.addColorStop(0, '#92400e');
      blockGrad.addColorStop(1, '#451a03');
      ctx.fillStyle = blockGrad;
      ctx.fill();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = '#fde68a';
      ctx.font = '600 11px JetBrains Mono, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`RESTRICTION ${Math.round(this.state.restriction)}%`, midX, chBottom - moundH - 10);
    }

    // 5. Channel Walls & Inlet/Outlet Pipes
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    ctx.strokeRect(chLeft, chTop, chWidth, chHeight);

    // Inlet arrow
    this._drawFlowArrow(ctx, 22, chBottom - chHeight * 0.45, 76, chBottom - chHeight * 0.45, '#38bdf8', `IN: ${this.state.inflow.toFixed(1)} L/s`);
    // Outlet arrow
    this._drawFlowArrow(ctx, chRight + 14, chBottom - chHeight * 0.35, W - 20, chBottom - chHeight * 0.35, '#10b981', `OUT: ${this.state.outflow.toFixed(1)} L/s`);

    // 6. Warning & Critical Threshold Lines
    const warnY = chBottom - (this.state.warningCm / this.state.maxCm) * chHeight;
    const critY = chBottom - (this.state.criticalCm / this.state.maxCm) * chHeight;

    this._drawThresholdLine(ctx, chLeft, chRight, warnY, 'rgba(245, 158, 11, 0.65)', `WARNING ${this.state.warningCm} cm`);
    this._drawThresholdLine(ctx, chLeft, chRight, critY, 'rgba(244, 63, 94, 0.78)', `CRITICAL ${this.state.criticalCm} cm`);

    // 7. Sensor Probes (US-01 & DS-02)
    this._drawSensorProbe(ctx, chLeft + 110, chTop - 16, upY, 'US-01 UPSTREAM', `${this.state.upstream.toFixed(1)} cm`);
    this._drawSensorProbe(ctx, chRight - 110, chTop - 16, dnY, 'DS-02 DOWNSTREAM', `${this.state.downstream.toFixed(1)} cm`);

    // 8. Top HUD Overlay
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(chLeft, 14, chWidth, 38);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(chLeft, 14, chWidth, 38);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 12px Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`DIAGNOSIS: ${this.state.condition.toUpperCase()}`, chLeft + 14, 37);

    const delta = (this.state.upstream - this.state.downstream).toFixed(1);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#38bdf8';
    ctx.font = '600 12px JetBrains Mono, monospace';
    ctx.fillText(`HEAD Δ: ${delta} cm  |  MODE: ${this.state.mode.toUpperCase()}`, chRight - 14, 37);
  }

  _drawThresholdLine(ctx, x1, x2, y, color, label) {
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(x1, y);
    ctx.lineTo(x2, y);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = color;
    ctx.font = '600 10px JetBrains Mono, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(label, x2 - 8, y - 5);
  }

  _drawSensorProbe(ctx, x, topY, waterY, label, valueText) {
    // Sensor box
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.fillRect(x - 14, topY, 28, 16);
    ctx.strokeRect(x - 14, topY, 28, 16);

    // Ultrasonic beam
    ctx.save();
    ctx.setLineDash([3, 3]);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.beginPath();
    ctx.moveTo(x, topY + 16);
    ctx.lineTo(x, waterY);
    ctx.stroke();
    ctx.restore();

    // Label
    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, x, topY - 18);

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 12px JetBrains Mono, monospace';
    ctx.fillText(valueText, x, topY - 5);
  }

  _drawFlowArrow(ctx, x1, y1, x2, y2, color, text) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    // Arrowhead
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - 8, y2 - 5);
    ctx.lineTo(x2 - 8, y2 + 5);
    ctx.closePath();
    ctx.fill();

    ctx.font = '600 11px JetBrains Mono, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(text, (x1 + x2) / 2, y1 - 12);
  }
}

window.DrainageChannelRenderer = DrainageChannelRenderer;
