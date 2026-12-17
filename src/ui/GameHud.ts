import type { Feedback, PublicState } from '../gameplay/RoundManager';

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

  constructor(parent: HTMLElement) {
    this.root.className = 'game-hud';
    this.status.className = 'hud-status';
    this.objective.className = 'hud-objective';
    this.prompt.className = 'hud-prompt';
    this.panel.className = 'hud-panel';
    this.crosshair.className = 'hud-crosshair';
    this.players.className = 'hud-players';
    this.players.textContent = 'Players: You';
    this.root.append(this.crosshair, this.players, this.status, this.objective, this.prompt, this.panel);
    parent.appendChild(this.root);
  }

  update(view: HudView): void {
    const s = view.state;
    const hearts = '♥'.repeat(Math.max(s.lives, 0));
    this.status.textContent = `Round ${s.roundNumber}   Progress ${s.progress}/${s.totalRounds}   Lives ${hearts}`;
    this.objective.textContent =
      s.phase === 'exploring' ? 'Look for anything out of place. Decide at the Exit Gate.' : '';
    if (view.note) this.objective.textContent += (this.objective.textContent ? '   ' : '') + view.note;
    if (view.playersText !== undefined) this.players.textContent = view.playersText;

    if (s.phase === 'exploring' && view.canDecide) {
      this.prompt.textContent = '[1] Something is wrong     [2] Everything is normal';
      this.prompt.style.opacity = '1';
    } else if (s.phase === 'exploring') {
      this.prompt.textContent = 'Reach the Exit Gate to decide';
      this.prompt.style.opacity = '0.6';
    } else {
      this.prompt.style.opacity = '0';
    }

    const f = view.feedback;
    if (s.phase === 'feedback' && f) {
      this.panel.className = `hud-panel show ${f.correct ? 'good' : 'bad'}`;
      this.panel.textContent = '';
      this.panel.append(
        line(f.correct ? 'Correct' : 'Wrong', 'title'),
        line(f.hadAnomaly ? `There was an anomaly: ${view.revealedName ?? 'unknown'}` : 'There was no anomaly this round.'),
        line(consequenceText(f.consequence)),
        ...(view.resultNote ? [line(view.resultNote)] : []),
        line(view.continueHint ?? 'Press Enter to continue', 'small'),
      );
    } else if (s.phase === 'finished' && f) {
      const won = s.sessionResult === 'won';
      this.panel.className = `hud-panel show ${won ? 'good' : 'bad'}`;
      this.panel.textContent = '';
      this.panel.append(
        line(won ? 'You made it out' : 'Game over', 'title'),
        line(f.correct ? 'Correct' : 'Wrong'),
        line(f.hadAnomaly ? `Anomaly was: ${view.revealedName ?? 'unknown'}` : 'There was no anomaly in the last round.'),
        line(`Rounds played ${s.roundNumber}   Progress ${s.progress}/${s.totalRounds}`),
        line(view.finishedHint ?? 'Press Enter to play again', 'small'),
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

function line(text: string, cls = ''): HTMLElement {
  const el = document.createElement('div');
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function consequenceText(c: Feedback['consequence']): string {
  switch (c) {
    case 'lifeLost':
      return 'You lose a life.';
    case 'progressReset':
      return 'Your progress is reset.';
    case 'gameEnded':
      return 'The run ends.';
    default:
      return 'Progress +1.';
  }
}
