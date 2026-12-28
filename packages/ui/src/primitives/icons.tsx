"use client";

import type { ReactElement } from "react";
import { PaperclipIcon as Paperclip } from "@phosphor-icons/react/Paperclip";
import { ArrowUpIcon as ArrowUp } from "@phosphor-icons/react/ArrowUp";
import { StopIcon as Stop } from "@phosphor-icons/react/Stop";
import { XIcon as X } from "@phosphor-icons/react/X";
import { ArrowDownIcon as ArrowDown } from "@phosphor-icons/react/ArrowDown";
import { PlusIcon as Plus } from "@phosphor-icons/react/Plus";
import { TrashIcon as Trash } from "@phosphor-icons/react/Trash";
import { SidebarSimpleIcon as SidebarSimple } from "@phosphor-icons/react/SidebarSimple";
import { CopyIcon as Copy } from "@phosphor-icons/react/Copy";
import { CheckIcon as Check } from "@phosphor-icons/react/Check";
import { CheckCircleIcon as CheckCircle } from "@phosphor-icons/react/CheckCircle";
import { CircleIcon as Circle } from "@phosphor-icons/react/Circle";
import { WarningCircleIcon as WarningCircle } from "@phosphor-icons/react/WarningCircle";
import { XCircleIcon as XCircle } from "@phosphor-icons/react/XCircle";
import { FileIcon as File } from "@phosphor-icons/react/File";
import { MagnifyingGlassIcon as MagnifyingGlass } from "@phosphor-icons/react/MagnifyingGlass";
import { ChatCircleIcon as ChatCircle } from "@phosphor-icons/react/ChatCircle";
import { CaretRightIcon as CaretRight } from "@phosphor-icons/react/CaretRight";
import { CaretDownIcon as CaretDown } from "@phosphor-icons/react/CaretDown";
import { SparkleIcon as Sparkle } from "@phosphor-icons/react/Sparkle";
import { WrenchIcon as Wrench } from "@phosphor-icons/react/Wrench";
import { ShieldIcon as Shield } from "@phosphor-icons/react/Shield";
import { RobotIcon as Robot } from "@phosphor-icons/react/Robot";
import { EnvelopeIcon as Envelope } from "@phosphor-icons/react/Envelope";
import { CodeIcon as Code } from "@phosphor-icons/react/Code";
import { GlobeIcon as Globe } from "@phosphor-icons/react/Globe";
import { PlugsIcon as Plugs } from "@phosphor-icons/react/Plugs";
import { ArrowClockwiseIcon as ArrowClockwise } from "@phosphor-icons/react/ArrowClockwise";
import { DownloadSimpleIcon as DownloadSimple } from "@phosphor-icons/react/DownloadSimple";
import { CornersOutIcon as CornersOut } from "@phosphor-icons/react/CornersOut";
import { PencilSimpleIcon as PencilSimple } from "@phosphor-icons/react/PencilSimple";
import { ArrowSquareOutIcon as ArrowSquareOut } from "@phosphor-icons/react/ArrowSquareOut";
import { GithubLogoIcon as GithubLogo } from "@phosphor-icons/react/GithubLogo";
import { GitBranchIcon as GitBranch } from "@phosphor-icons/react/GitBranch";
import { TerminalIcon as Terminal } from "@phosphor-icons/react/Terminal";
import { TextAlignLeftIcon as TextAlignLeft } from "@phosphor-icons/react/TextAlignLeft";
import { PlayCircleIcon as PlayCircle } from "@phosphor-icons/react/PlayCircle";
import { FlaskIcon as Flask } from "@phosphor-icons/react/Flask";
import { ArrowUpRightIcon as ArrowUpRight } from "@phosphor-icons/react/ArrowUpRight";
import { CommandIcon as Command } from "@phosphor-icons/react/Command";
import { BooksIcon as Books } from "@phosphor-icons/react/Books";

/** Phosphor icons (MIT). Regular weight is the default; fill marks active or completed states. */
const ICONS = {
  attach: Paperclip,
  send: ArrowUp,
  stop: Stop,
  close: X,
  down: ArrowDown,
  plus: Plus,
  trash: Trash,
  sidebar: SidebarSimple,
  copy: Copy,
  check: Check,
  checkCircle: CheckCircle,
  circle: Circle,
  alertCircle: WarningCircle,
  xCircle: XCircle,
  file: File,
  search: MagnifyingGlass,
  chat: ChatCircle,
  chevronRight: CaretRight,
  chevronDown: CaretDown,
  sparkles: Sparkle,
  wrench: Wrench,
  shield: Shield,
  bot: Robot,
  mail: Envelope,
  code: Code,
  globe: Globe,
  plug: Plugs,
  refresh: ArrowClockwise,
  download: DownloadSimple,
  expand: CornersOut,
  edit: PencilSimple,
  externalLink: ArrowSquareOut,
  github: GithubLogo,
  git: GitBranch,
  terminal: Terminal,
  extract: TextAlignLeft,
  active: PlayCircle,
  flask: Flask,
  arrowUpRight: ArrowUpRight,
  slash: Command,
  books: Books,
};

export type IconName = keyof typeof ICONS;

const FILLED = new Set<IconName>(["checkCircle", "stop", "active"]);

export function Icon({
  name,
  size = 16,
  className,
  weight,
  "data-open": dataOpen,
}: {
  name: IconName;
  size?: number;
  className?: string;
  weight?: "regular" | "fill";
  "data-open"?: "true" | "false" | undefined;
}): ReactElement {
  const PhosphorIcon = ICONS[name];
  if (!PhosphorIcon) return <></>;
  const resolvedWeight = weight ?? (FILLED.has(name) ? "fill" : "regular");
  return (
    <PhosphorIcon
      className={className ? `avrel-icon ${className}` : "avrel-icon"}
      size={size >= 20 ? 20 : 16}
      weight={resolvedWeight}
      data-icon={name}
      data-weight={resolvedWeight}
      data-open={dataOpen}
      aria-hidden="true"
      focusable="false"
    />
  );
}
