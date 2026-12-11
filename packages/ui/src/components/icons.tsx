/// <reference path="../assets.d.ts" />
/**
 * Icons exported from the final Figma design (packages/ui/src/icons).
 * Each SVG is drawn as a CSS mask, so it takes the current text color:
 * color it with a token class, e.g. <Icon name="clock" className="text-star-medium" />.
 */
import archive from "../icons/archive.svg";
import bell from "../icons/bell.svg";
import board from "../icons/board.svg";
import branch from "../icons/branch.svg";
import calendar from "../icons/calendar.svg";
import cap from "../icons/cap.svg";
import chevron from "../icons/chevron.svg";
import clock from "../icons/clock.svg";
import crown from "../icons/crown.svg";
import cycle from "../icons/cycle.svg";
import externalLink from "../icons/external-link.svg";
import flame from "../icons/flame.svg";
import flameHard from "../icons/flame-hard.svg";
import gear from "../icons/gear.svg";
import glow from "../icons/glow.svg";
import home from "../icons/home.svg";
import issue from "../icons/issue.svg";
import lock from "../icons/lock.svg";
import logOut from "../icons/log-out.svg";
import merge from "../icons/merge.svg";
import more from "../icons/more.svg";
import orbit from "../icons/orbit.svg";
import orbitOuter from "../icons/orbit-outer.svg";
import pullRequest from "../icons/pull-request.svg";
import star from "../icons/score-star.svg";
import starEmpty from "../icons/star-empty.svg";
import sort from "../icons/sort.svg";
import trophy from "../icons/trophy.svg";
import user from "../icons/user.svg";

export const ICONS = {
  archive,
  bell,
  board,
  branch,
  calendar,
  cap,
  chevron,
  clock,
  crown,
  cycle,
  "external-link": externalLink,
  flame,
  "flame-hard": flameHard,
  gear,
  glow,
  home,
  issue,
  lock,
  "log-out": logOut,
  merge,
  more,
  orbit,
  "orbit-outer": orbitOuter,
  "pull-request": pullRequest,
  star,
  "star-empty": starEmpty,
  sort,
  trophy,
  user,
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 14, height, className = "", label }: { name: IconName; size?: number; height?: number; className?: string; label?: string }) {
  const url = `url("${ICONS[name]}")`;
  return (
    <span
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`ga-icon ${className}`}
      style={{ width: size, height: height ?? size, maskImage: url, WebkitMaskImage: url }}
    />
  );
}
