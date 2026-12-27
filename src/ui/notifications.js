/**
 * Accessible toast notification stack using native `popover="manual"`
 * with `ariaNotify()` and ARIA live-region fallback.
 */
export class NotificationCenter {
  constructor() {
    this.container = document.getElementById('toast-region');
    this.liveRegion = document.getElementById('sr-live-region');
    this.pendingQueue = [];
    this.activeToasts = [];
  }

  announce(message) {
    if (typeof document.ariaNotify === 'function') {
      try {
        document.ariaNotify(message);
        return;
      } catch {
        // Fallback to live region
      }
    }
    if (this.liveRegion) {
      this.liveRegion.textContent = '';
      requestAnimationFrame(() => {
        this.liveRegion.textContent = message;
      });
    }
  }

  show(message, { variant = 'info', durationMs = 3600 } = {}) {
    // Suppress visual toasts while a blocking modal dialog is open; announce cleanly when closed
    const openModal = document.querySelector('dialog[open]:modal');
    if (openModal) {
      this.pendingQueue.push({ message, variant, durationMs });
      return;
    }

    this.announce(message);
    if (!this.container) return;

    const toast = document.createElement('div');
    toast.className = `toast-item toast-${variant}`;
    toast.setAttribute('popover', 'manual');

    const icon = document.createElement('span');
    icon.className = 'toast-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = variant === 'success' ? '✓' : variant === 'warning' ? '!' : '•';

    const text = document.createElement('span');
    text.className = 'toast-text';
    text.textContent = message;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.textContent = '×';

    toast.append(icon, text, closeBtn);
    this.container.appendChild(toast);

    const dismiss = () => {
      clearTimeout(timer);
      if (toast.isConnected) {
        try {
          if (typeof toast.hidePopover === 'function') toast.hidePopover();
        } catch {
          // ignore
        }
        toast.remove();
      }
      this.activeToasts = this.activeToasts.filter((t) => t !== toast);
      this._repositionStack();
    };

    closeBtn.addEventListener('click', dismiss);

    try {
      if (typeof toast.showPopover === 'function') toast.showPopover();
    } catch {
      // Fallback for environments without Popover API
    }

    this.activeToasts.push(toast);
    this._repositionStack();

    let timer = setTimeout(() => {
      if (toast.contains(document.activeElement)) {
        // Pause auto-dismiss while keyboard focus is inside the toast
        toast.addEventListener('focusout', () => setTimeout(dismiss, 1400), { once: true });
      } else {
        dismiss();
      }
    }, durationMs);
  }

  flushPending() {
    if (document.querySelector('dialog[open]:modal')) return;
    while (this.pendingQueue.length > 0) {
      const next = this.pendingQueue.shift();
      this.show(next.message, { variant: next.variant, durationMs: next.durationMs });
    }
  }

  _repositionStack() {
    this.activeToasts.forEach((toast, idx) => {
      toast.style.setProperty('--toast-index', String(idx));
    });
  }
}
