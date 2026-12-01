// The global event: the site announcement and the global event clock, and the freeze of the global leaderboard;
// plus the class settings (invite code). Since #180 it never refuses gameplay: `enforceWindow` is stored but unused.
import { PUBLIC_ANNOUNCEMENT_AUDIENCES } from "../../shared/contract.ts";
import type { Announcement, LiveEvent, Settings } from "../../shared/contract.ts";
import { AppError } from "../domain/types.ts";
import type { EventRepository, SettingsRepository } from "../repositories/config-repositories.ts";
import { noopCachePurger, type CachePurger } from "./CachePurger.ts";

/** The event's own times must make sense: it ends after it starts, and the board freezes before the end. Classes use it too. */
export const assertEventWindow = (event: { startsAt: string | null; endsAt: string | null; freezeAt: string | null }): void => {
  const { startsAt, endsAt, freezeAt } = event;
  if (startsAt !== null && endsAt !== null && Date.parse(endsAt) <= Date.parse(startsAt)) throw new AppError(400, "the event must end after it starts");
  if (freezeAt !== null && endsAt !== null && Date.parse(freezeAt) > Date.parse(endsAt)) throw new AppError(400, "freeze the leaderboard before the event ends");
};

/** Who asks for a targeted announcement: the site owner, a full account, or a guest. */
export type AnnouncementViewer = "admin" | "user" | "guest";

export class EventService {
  private readonly events: EventRepository;
  private readonly settingsRepo: SettingsRepository;
  private readonly now: () => Date;
  private readonly purger: CachePurger;

  constructor(deps: { events: EventRepository; settings: SettingsRepository; now: () => Date; purger?: CachePurger }) {
    this.events = deps.events;
    this.settingsRepo = deps.settings;
    this.now = deps.now;
    this.purger = deps.purger ?? noopCachePurger;
  }

  async get(): Promise<{ event: LiveEvent; serverTime: string }> {
    return { event: await this.events.get(), serverTime: this.now().toISOString() };
  }

  /**
   * What the public, CDN-cached GET /api/event carries (#228): the event with its announcement only when that is
   * for everyone or for guests. An announcement for signed-in players or a class is left out, so a stranger never
   * sees it; it rides on GET /api/session instead (`announcementFor`).
   */
  async getPublic(): Promise<{ event: LiveEvent; serverTime: string }> {
    const body = await this.get();
    const a = body.event.announcement;
    return a !== null && !PUBLIC_ANNOUNCEMENT_AUDIENCES.includes(a.audience) ? { ...body, event: { ...body.event, announcement: null } } : body;
  }

  /**
   * The site announcement for this session when the public event leaves it out (#228): signed-in players with an
   * account (and the site owner) see a "signed-in" one; active members of its class (and the owner) a "class" one.
   * One `config:event` read, plus a membership check only for a class announcement.
   */
  async announcementFor(viewer: AnnouncementViewer, isMember: (classId: string) => Promise<boolean>): Promise<Announcement | null> {
    const a = (await this.events.get()).announcement;
    if (a === null || PUBLIC_ANNOUNCEMENT_AUDIENCES.includes(a.audience)) return null;
    if (viewer === "guest") return null;
    if (a.audience === "signed-in") return a;
    if (viewer === "admin") return a;
    return a.classId !== null && (await isMember(a.classId)) ? a : null;
  }

  async save(event: LiveEvent): Promise<{ event: LiveEvent; serverTime: string }> {
    assertEventWindow(event);
    await this.events.save(event);
    // Both public GETs read the event: /api/event directly, /api/leaderboard through the freeze moment.
    await this.purger.purge(["event", "leaderboard"]);
    return this.get();
  }

  /** The moment the public leaderboard is frozen at, or null when it is live. */
  async freezeMoment(): Promise<string | null> {
    const { freezeAt } = await this.events.get();
    return freezeAt !== null && this.now().getTime() >= Date.parse(freezeAt) ? freezeAt : null;
  }

  settings(): Promise<Settings> {
    return this.settingsRepo.get();
  }

  async saveSettings(settings: Settings): Promise<Settings> {
    await this.settingsRepo.save(settings);
    return settings;
  }
}
