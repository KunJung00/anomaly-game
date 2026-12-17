import type { Feedback, PublicState } from '../gameplay/RoundManager';
import { t } from '../i18n/I18n';
import { anomalyName } from '../i18n/labels';

export interface HudView {
  state: PublicState;
  areaName: string | null;
  /** The player may submit a decision right now. */
  canDecide: boolean;
  feedback: Feedback | null;
  /** Name of the anomaly, revealed only in feedback. */
  revealedName: string | null;
  /** Multiplayer extras (all optional; singleplayer does not set them). */
  note?: string | null;
  continueHint?: string;
  finishedHint?: string;
  playersText?: string;
  /** Extra line in the result panel (for example the team vote). */
  resultNote?: string;
}

/** GameHud — DOM overlay for round status, objective, decision prompt, feedback and the end screen. */
export class GameHud {
  readonly root = document.createElement('div');
  private readonly status = document.createElement('div');
  private readonly objective = document.createElement('div');
  private readonly prompt = document.createElement('div');
  private readonly panel = document.createElement('div');
  private readonly crosshair = document.createElement('div');
  private readonly players = document.createElement('div');
  private revealProvider: ((anomalyId: string) => string | null) | null = null;
  private revealKey = '';
  private revealImage: string | null = null;

  constructor(parent: HTMLElement) {
    this.root.className = 'game-hud';
    this.status.className = 'hud-status';
    this.objective.className = 'hud-objective';
    this.prompt.className = 'hud-prompt';
    this.panel.className = 'hud-panel';
    this.crosshair.className = 'hud-crosshair';
    this.players.className = 'hud-players';
    this.players.textContent = t('hud.playersYou');
    this.root.append(this.crosshair, this.players, this.status, this.objective, this.prompt, this.panel);
    parent.appendChild(this.root);
  }

  /** Gives the HUD a way to take a picture of an anomaly for the result panel. */
  setRevealProvider(provider: ((anomalyId: string) => string | null) | null): void {
    this.revealProvider = provider;
    this.revealKey = '';
  }

  /** The picture is taken once per result (the panel is redrawn every frame). */
  private reveal(f: Feedback, round: number): HTMLElement | null {
    if (!f.hadAnomaly || !f.anomalyId || !this.revealProvider) return null;
    const key = `${round}:${f.anomalyId}`;
    if (key !== this.revealKey) {
      this.revealKey = key;
      this.revealImage = this.revealProvider(f.anomalyId);
    }
    if (!this.revealImage) return null;
    const img = document.createElement('img');
    img.className = 'reveal';
    img.src = this.revealImage;
    img.alt = t('hud.revealAlt');
    return img;
  }

  update(view: HudView): void {
    const s = view.state;
    const hearts = '♥'.repeat(Math.max(s.lives, 0));
    this.status.textContent = t('hud.status', { round: s.roundNumber, progress: s.progress, total: s.totalRounds, hearts });
    this.objective.textContent =
      s.phase === 'exploring' ? t('hud.objective') : '';
    if (view.note) this.objective.textContent += (this.objective.textContent ? '   ' : '') + view.note;
    this.players.textContent = view.playersText ?? t('hud.playersYou');

    if (s.phase === 'exploring' && view.canDecide) {
      this.prompt.textContent = t('hud.decide');
      this.prompt.style.opacity = '1';
    } else if (s.phase === 'exploring') {
      this.prompt.textContent = t('hud.reachGate');
      this.prompt.style.opacity = '0.6';
    } else {
      this.prompt.style.opacity = '0';
    }

    const f = view.feedback;
    if (s.phase === 'feedback' && f) {
      this.panel.className = `hud-panel show ${f.correct ? 'good' : 'bad'}`;
      this.panel.textContent = '';
      const name = anomalyName(f.anomalyId) ?? view.revealedName ?? t('hud.unknown');
      this.panel.append(
        line(f.correct ? t('hud.correct') : t('hud.wrong'), 'title'),
        line(f.hadAnomaly ? t('hud.hadAnomaly', { name }) : t('hud.noAnomaly')),
        ...optional(this.reveal(f, s.roundNumber)),
        line(consequenceText(f.consequence)),
        ...(view.resultNote ? [line(view.resultNote)] : []),
        line(view.continueHint ?? t('hud.continue'), 'small'),
      );
    } else if (s.phase === 'finished' && f) {
      const won = s.sessionResult === 'won';
      this.panel.className = `hud-panel show ${won ? 'good' : 'bad'}`;
      this.panel.textContent = '';
      const name = anomalyName(f.anomalyId) ?? view.revealedName ?? t('hud.unknown');
      this.panel.append(
        line(won ? t('hud.won') : t('hud.gameOver'), 'title'),
        line(f.correct ? t('hud.correct') : t('hud.wrong')),
        line(f.hadAnomaly ? t('hud.anomalyWas', { name }) : t('hud.noAnomalyLast')),
        ...optional(this.reveal(f, s.roundNumber)),
        line(t('hud.roundsPlayed', { round: s.roundNumber, progress: s.progress, total: s.totalRounds })),
        line(view.finishedHint ?? t('hud.playAgain'), 'small'),
      );
    } else {
      this.panel.className = 'hud-panel';
      this.panel.textContent = '';
    }
  }

  setVisible(visible: boolean): void {
    this.root.style.display = visible ? '' : 'none';
  }

  dispose(): void {
    this.root.remove();
  }
}

function optional(el: HTMLElement | null): HTMLElement[] {
  return el ? [el] : [];
}

function line(text: string, cls = ''): HTMLElement {
  const el = document.createElement('div');
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function consequenceText(c: Feedback['consequence']): string {
  switch (c) {
    case 'lifeLost':
      return t('hud.lifeLost');
    case 'progressReset':
      return t('hud.progressReset');
    case 'gameEnded':
      return t('hud.gameEnded');
    default:
      return t('hud.progressUp');
  }
}
