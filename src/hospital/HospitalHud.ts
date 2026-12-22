import type { Floor } from './elevator/ElevatorVote';
import { t } from '../i18n/I18n';
import { areaLabel } from '../i18n/labels';

export interface HospitalHudView {
  roundNumber: number;
  progress: number;
  totalRounds: number;
  lives: number;
  /** Where the player is (room name) or null. */
  areaName: string | null;
  /** How many rooms are open in this round. */
  openRooms: number;
  /** Short prompt for the thing the player can do right now (null = none). */
  prompt: string | null;
  vote: { open: boolean; secondsLeft: number | null; total: number; floor1: number; floor2: number; mine: Floor | null } | null;
  result: { lines: readonly string[]; countdown: number | null } | null;
}

const PANEL =
  'position:fixed;background:rgba(10,14,16,0.72);color:#c3d2d6;font:14px sans-serif;border-radius:4px;padding:8px 14px;pointer-events:none;z-index:6;';

/**
 * HospitalHud — the minimal horror UI for MAP_002: round status, an interaction prompt, the elevator vote (Floor 1 and
 * Floor 2) and the round result. Dark translucent panels, muted gray text, emergency red for warnings only.
 * It shows no anomaly information before the decision.
 */
export class HospitalHud {
  private readonly root = document.createElement('div');
  private readonly status = document.createElement('div');
  private readonly prompt = document.createElement('div');
  private readonly vote = document.createElement('div');
  private readonly result = document.createElement('div');
  private readonly bar = document.createElement('div');
  private readonly barFill = document.createElement('div');
  private readonly floor1 = document.createElement('div');
  private readonly floor2 = document.createElement('div');
  private readonly voteTitle = document.createElement('div');

  constructor(parent: HTMLElement) {
    this.root.dataset.hud = 'hospital';
    this.status.style.cssText = `${PANEL}left:16px;top:16px;`;
    this.prompt.style.cssText = `${PANEL}left:50%;bottom:16%;transform:translateX(-50%);display:none;`;
    this.vote.style.cssText = `${PANEL}left:50%;top:18%;transform:translateX(-50%);display:none;min-width:360px;text-align:center;`;
    this.result.style.cssText = `${PANEL}left:50%;top:40%;transform:translateX(-50%);display:none;text-align:center;font-size:20px;padding:16px 28px;`;

    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:14px;justify-content:center;margin:8px 0;';
    for (const el of [this.floor1, this.floor2]) {
      el.style.cssText = 'flex:1;padding:10px;border:2px solid #4a565b;border-radius:4px;background:#15181a;';
      row.appendChild(el);
    }
    this.bar.style.cssText = 'height:6px;background:#2c3236;border-radius:3px;overflow:hidden;';
    this.barFill.style.cssText = 'height:100%;width:100%;background:#8aa5ad;';
    this.bar.appendChild(this.barFill);
    this.voteTitle.style.cssText = 'font-size:13px;letter-spacing:0.08em;text-transform:uppercase;color:#8aa5ad;';
    this.vote.append(this.voteTitle, row, this.bar);

    this.root.append(this.status, this.prompt, this.vote, this.result);
    parent.appendChild(this.root);
  }

  setVisible(visible: boolean): void {
    this.root.style.display = visible ? '' : 'none';
  }

  update(view: HospitalHudView): void {
    const hearts = '\u2665'.repeat(Math.max(0, view.lives));
    const status = t('hosp.status', { round: view.roundNumber, progress: view.progress, total: view.totalRounds, hearts, rooms: view.openRooms });
    this.status.textContent = view.areaName ? `${status} \u00b7 ${areaLabel(view.areaName)}` : status;

    this.prompt.style.display = view.prompt ? '' : 'none';
    if (view.prompt) this.prompt.textContent = view.prompt;

    const v = view.vote;
    this.vote.style.display = v?.open ? '' : 'none';
    if (v?.open) {
      this.voteTitle.textContent = t('hosp.voteTitle');
      this.paintFloor(this.floor1, 1, t('hosp.floor1'), v.floor1, v.mine === 1);
      this.paintFloor(this.floor2, 2, t('hosp.floor2'), v.floor2, v.mine === 2);
      this.barFill.style.width = v.secondsLeft === null ? '100%' : `${Math.max(0, Math.min(1, v.secondsLeft / 15)) * 100}%`;
      this.barFill.style.background = v.secondsLeft !== null && v.secondsLeft <= 3 ? '#a8423a' : '#8aa5ad';
    }

    const r = view.result;
    this.result.style.display = r ? '' : 'none';
    if (r) {
      this.result.replaceChildren(...r.lines.map((line) => {
        const p = document.createElement('div');
        p.textContent = line;
        return p;
      }));
      if (r.countdown !== null) {
        const c = document.createElement('div');
        c.textContent = t('hosp.nextRound', { seconds: Math.ceil(r.countdown) });
        c.style.cssText = 'font-size:14px;color:#8aa5ad;margin-top:8px;';
        this.result.appendChild(c);
      }
    }
  }

  dispose(): void {
    this.root.remove();
  }

  private paintFloor(el: HTMLElement, floor: Floor, label: string, count: number, mine: boolean): void {
    el.style.borderColor = mine ? '#d9a441' : '#4a565b';
    el.style.background = mine ? '#2b2416' : '#15181a';
    el.textContent = `${floor}  \u2014  ${label}  (${count})`;
  }
}
