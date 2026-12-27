import { RAMP_CATALOG, RAMP_TYPES, PARK_PRESETS } from '../scene/rampMath.js';
import { MR_SCALE_PRESETS } from '../xr/xrManager.js';

/**
 * Clean inline SVG silhouettes for each of the 6 ramp archetypes so players can recognize
 * every ramp profile at a glance.
 */
const RAMP_ICONS = {
  halfpipe: `<svg aria-hidden="true" viewBox="0 0 64 28"><path d="M4 6h8v14q0 4 8 4h24q8 0 8-4V6h8v20H4Z" fill="currentColor" opacity="0.22"/><path d="M4 6h8c0 12 4 18 12 18h16c8 0 12-6 12-18h8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><circle cx="12" cy="6" r="2.2" fill="#FF5A1F"/><circle cx="52" cy="6" r="2.2" fill="#FF5A1F"/></svg>`,
  quarterpipe: `<svg aria-hidden="true" viewBox="0 0 64 28"><path d="M8 24h14c12 0 18-6 20-18h14v18Z" fill="currentColor" opacity="0.22"/><path d="M8 24h14c12 0 18-6 20-18h14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><circle cx="42" cy="6" r="2.2" fill="#FF5A1F"/></svg>`,
  funbox: `<svg aria-hidden="true" viewBox="0 0 64 28"><path d="M6 24L20 12h24l14 12Z" fill="currentColor" opacity="0.22"/><path d="M6 24L20 12h24l14 12" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linejoin="round"/><path d="M12 17L22 8h20l10 9" fill="none" stroke="#FF5A1F" stroke-width="2.4" stroke-linecap="round"/></svg>`,
  kicker: `<svg aria-hidden="true" viewBox="0 0 64 28"><path d="M4 24c10 0 16-4 20-14v14Zm36-14h6l14 14H40Z" fill="currentColor" opacity="0.22"/><path d="M4 24c10 0 16-4 20-14M40 10h6l14 14" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><path d="M26 24h12" stroke="#F59E0B" stroke-width="3" stroke-dasharray="3 3"/></svg>`,
  spine: `<svg aria-hidden="true" viewBox="0 0 64 28"><path d="M8 24c12 0 20-5 24-18 4 13 12 18 24 18Z" fill="currentColor" opacity="0.22"/><path d="M8 24c12 0 20-5 24-18 4 13 12 18 24 18" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><circle cx="32" cy="6" r="2.3" fill="#0EA5E9"/></svg>`,
  wavebank: `<svg aria-hidden="true" viewBox="0 0 64 28"><path d="M4 24c5 0 7-9 12-9s7 9 14 9h6c9 0 13-5 16-16h8v16Z" fill="currentColor" opacity="0.22"/><path d="M4 24c5 0 7-9 12-9s7 9 14 9h6c9 0 13-5 16-16h8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><path d="M18 18q11-14 22 0" fill="none" stroke="#00B894" stroke-width="2.5" stroke-linecap="round"/></svg>`,
};

/**
 * Non-modal Ramp Selector & Custom Mixed Reality Park Builder drawer.
 * Uses `<dialog popover="manual">` so the user can keep viewing/testing the live 3D skatepark
 * while picking presets, adding any of the 6 ramp types, rotating/nudging ramps, or scaling for MR.
 */
export class RampDrawerUI {
  constructor({ parkManager, xrManager, onPresetLoaded, onSkaterReset, notifications }) {
    this.park = parkManager;
    this.xr = xrManager;
    this.onPresetLoaded = onPresetLoaded;
    this.onSkaterReset = onSkaterReset;
    this.notifications = notifications;

    this.drawer = document.getElementById('ramp-drawer');
    this.toggleBtn = document.getElementById('btn-open-ramps');
    this.closeBtn = document.getElementById('btn-close-ramps');
    this.presetListEl = document.getElementById('preset-list');
    this.rampGridEl = document.getElementById('ramp-catalog-grid');
    this.activeRampsEl = document.getElementById('active-ramps-list');
    this.activeCountEl = document.getElementById('active-ramps-count');
    this.mrScaleGroupEl = document.getElementById('mr-scale-group');
    this.clearParkBtn = document.getElementById('btn-clear-park');
    this.rotateWholeBtn = document.getElementById('btn-rotate-whole-park');
    this.placeFloorBtn = document.getElementById('btn-place-mr-floor');

    this._isOpen = false;
    this._bindEvents();
    this._renderStaticSections();
    this.renderDynamicState();
  }

  _bindEvents() {
    this.toggleBtn?.addEventListener('click', () => this.toggle());
    this.closeBtn?.addEventListener('click', () => this.close());

    this.drawer?.addEventListener('toggle', (e) => {
      this._isOpen = e.newState === 'open';
      this.toggleBtn?.setAttribute('aria-expanded', String(this._isOpen));
      this.park.setEditHighlightVisible(this._isOpen);
    });

    this.clearParkBtn?.addEventListener('click', () => {
      this.park.clearRamps(true);
      this.onSkaterReset({ x: 0, z: 0, yaw: 0 });
      this.notifications.show('Cleared all ramps — flat concrete studio ready.', { variant: 'info' });
    });

    this.rotateWholeBtn?.addEventListener('click', () => {
      this.xr.rotateParkInMR(Math.PI / 4);
      this.notifications.show('Rotated Mixed Reality park 45°.', { variant: 'info', durationMs: 2000 });
    });

    this.placeFloorBtn?.addEventListener('click', () => {
      if (this.xr.mode !== 'immersive-ar') {
        this.notifications.show('Enter Mixed Reality (AR) to anchor the park onto your real floor or table.', {
          variant: 'info',
        });
        return;
      }
      const placing = this.xr.togglePlacementMode();
      this.notifications.show(
        placing ? 'Aim at your floor or table and tap/pull trigger to anchor park.' : 'Park placement locked.',
        { variant: 'success' }
      );
      if (placing) this.close();
    });

    this.park.onChange(() => this.renderDynamicState());
    this.xr.onChange(() => this.renderDynamicState());
  }

  open() {
    if (!this.drawer) return;
    if (typeof this.drawer.showPopover === 'function') {
      try {
        this.drawer.showPopover();
      } catch {
        this.drawer.setAttribute('open', '');
      }
    } else {
      this.drawer.setAttribute('open', '');
    }
    this._isOpen = true;
    this.toggleBtn?.setAttribute('aria-expanded', 'true');
    this.park.setEditHighlightVisible(true);
  }

  close() {
    if (!this.drawer) return;
    if (typeof this.drawer.hidePopover === 'function') {
      try {
        this.drawer.hidePopover();
      } catch {
        this.drawer.removeAttribute('open');
      }
    } else {
      this.drawer.removeAttribute('open');
    }
    this._isOpen = false;
    this.toggleBtn?.setAttribute('aria-expanded', 'false');
    this.park.setEditHighlightVisible(false);
  }

  toggle() {
    if (this._isOpen) this.close();
    else this.open();
  }

  _renderStaticSections() {
    // 1. Multi-Ramp Skatepark Presets
    if (this.presetListEl) {
      this.presetListEl.replaceChildren();
      const multiPresets = ['full_park', 'vert_arena', 'street_plaza', 'big_air'];
      for (const key of multiPresets) {
        const preset = PARK_PRESETS[key];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'preset-chip';
        btn.dataset.presetId = preset.id;
        btn.innerHTML = `<span class="preset-chip-title">${preset.name}</span><span class="preset-chip-sub">${preset.ramps.length} ramps</span>`;
        btn.addEventListener('click', () => {
          this.park.loadPreset(preset);
          this.onPresetLoaded(preset);
          this.notifications.show(`Loaded ${preset.name} (${preset.ramps.length} ramps)`, { variant: 'success' });
        });
        this.presetListEl.appendChild(btn);
      }
    }

    // 2. All 6 Individual Ramp Types (Play Solo OR + Add to Park)
    if (this.rampGridEl) {
      this.rampGridEl.replaceChildren();
      for (const type of RAMP_TYPES) {
        const info = RAMP_CATALOG[type];
        const card = document.createElement('article');
        card.className = 'ramp-card';
        card.dataset.rampType = type;

        card.innerHTML = `
          <div class="ramp-card-top">
            <div class="ramp-card-icon">${RAMP_ICONS[type] || ''}</div>
            <div class="ramp-card-heading">
              <span class="ramp-cat">${info.category}</span>
              <h3>${info.name}</h3>
            </div>
          </div>
          <p class="ramp-desc">${info.description}</p>
          <div class="ramp-card-actions">
            <button type="button" class="btn-ramp-solo" data-action="solo">Play Solo</button>
            <button type="button" class="btn-ramp-add" data-action="add">+ Add Ramp</button>
          </div>
        `;

        card.querySelector('[data-action="solo"]').addEventListener('click', () => {
          this.park.loadSingleRamp(type);
          this.onSkaterReset({
            x: type === 'halfpipe' ? 0 : -5.4,
            z: 0,
            yaw: Math.PI / 2,
          });
          this.notifications.show(`Switched park to ${info.name}`, { variant: 'success' });
        });

        card.querySelector('[data-action="add"]').addEventListener('click', () => {
          const placed = this.park.addRamp(type);
          if (placed) {
            this.notifications.show(`Added ${info.shortName} to your skatepark`, { variant: 'success' });
          }
        });

        this.rampGridEl.appendChild(card);
      }
    }

    // 3. Mixed Reality Room Scale Presets
    if (this.mrScaleGroupEl) {
      this.mrScaleGroupEl.replaceChildren();
      for (const preset of MR_SCALE_PRESETS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'scale-chip';
        btn.dataset.scaleId = preset.id;
        btn.innerHTML = `<strong>${preset.label}</strong><span>${Math.round(preset.scale * 100)}%</span>`;
        btn.addEventListener('click', () => {
          this.xr.applyScalePreset(preset.id, true);
          this.notifications.show(`MR scale set to ${preset.label} (${preset.detail})`, {
            variant: 'info',
            durationMs: 2400,
          });
        });
        this.mrScaleGroupEl.appendChild(btn);
      }
    }
  }

  renderDynamicState() {
    // Highlight active preset
    this.presetListEl?.querySelectorAll('.preset-chip').forEach((btn) => {
      const active = btn.dataset.presetId === this.park.activePresetId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    // Highlight active MR scale preset
    this.mrScaleGroupEl?.querySelectorAll('.scale-chip').forEach((btn) => {
      const active = btn.dataset.scaleId === this.xr.scalePresetId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    });

    // Update count badge
    if (this.activeCountEl) {
      this.activeCountEl.textContent = String(this.park.ramps.length);
    }

    // Render list of placed ramps with Select / Rotate / Remove controls
    if (this.activeRampsEl) {
      this.activeRampsEl.replaceChildren();
      if (this.park.ramps.length === 0) {
        const empty = document.createElement('li');
        empty.className = 'active-ramp-empty';
        empty.textContent = 'No ramps placed. Pick a preset or click "+ Add Ramp" above.';
        this.activeRampsEl.appendChild(empty);
      } else {
        for (const ramp of this.park.ramps) {
          const info = RAMP_CATALOG[ramp.type];
          const li = document.createElement('li');
          li.className = 'active-ramp-row';
          if (ramp.id === this.park.selectedRampId) li.classList.add('is-selected');

          const selectBtn = document.createElement('button');
          selectBtn.type = 'button';
          selectBtn.className = 'active-ramp-select';
          const deg = Math.round((((ramp.rotation ?? 0) * 180) / Math.PI + 360) % 360);
          selectBtn.textContent = `${info.shortName} (${Math.round(ramp.x)}m, ${Math.round(ramp.z)}m · ${deg}°)`;
          selectBtn.addEventListener('click', () => {
            this.park.selectRamp(ramp.id);
            this.park.setEditHighlightVisible(this._isOpen);
          });

          const rotateBtn = document.createElement('button');
          rotateBtn.type = 'button';
          rotateBtn.className = 'btn-mini';
          rotateBtn.setAttribute('aria-label', `Rotate ${info.shortName} 45 degrees`);
          rotateBtn.textContent = '↻ 45°';
          rotateBtn.addEventListener('click', () => this.park.rotateRamp(ramp.id, Math.PI / 4));

          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn-mini btn-mini-danger';
          delBtn.setAttribute('aria-label', `Remove ${info.shortName}`);
          delBtn.textContent = '×';
          delBtn.addEventListener('click', () => this.park.removeRamp(ramp.id));

          li.append(selectBtn, rotateBtn, delBtn);
          this.activeRampsEl.appendChild(li);
        }
      }
    }
  }
}
