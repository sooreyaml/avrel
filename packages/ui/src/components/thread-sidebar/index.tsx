"use client";

import {
  forwardRef,
  useEffect,
  useMemo,
  useRef,
  useState,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { cn } from "../../lib/cn.js";
import { useControllableState, useMediaQuery } from "../../lib/hooks.js";
import { Button, Input } from "../../primitives/controls.js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "../../primitives/dialog.js";
import { Icon } from "../../primitives/icons.js";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from "../../primitives/popover.js";

export interface AvrelThreadSummary {
  id: string;
  title: string;
  updatedAt?: string | number | Date | null;
  status?: "idle" | "running" | "awaiting_input" | "error";
  unread?: boolean;
}

export interface ThreadSidebarProps extends Omit<
  HTMLAttributes<HTMLElement>,
  "children" | "onSelect"
> {
  threads: readonly AvrelThreadSummary[];
  activeId?: string;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onDelete?: (id: string) => void | Promise<void>;
  searchable?: boolean;
  collapsed?: boolean;
  defaultCollapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  headerSlot?: ReactNode;
  footerSlot?: ReactNode;
  /** Reference time for date grouping; defaults to the current time. */
  now?: Date | number;
  mobileOpen?: boolean;
  onMobileOpenChange?: (open: boolean) => void;
}

export type ThreadDateGroup = "Today" | "Yesterday" | "Previous 7 Days" | "Older";
const GROUPS: readonly ThreadDateGroup[] = ["Today", "Yesterday", "Previous 7 Days", "Older"];

function timestamp(value: AvrelThreadSummary["updatedAt"]): number {
  if (value === null || value === undefined) return NaN;
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

export function groupThreadsByDate(
  threads: readonly AvrelThreadSummary[],
  now: Date | number = new Date(),
): Array<{ label: ThreadDateGroup; threads: AvrelThreadSummary[] }> {
  const current = new Date(now);
  const today = new Date(current.getFullYear(), current.getMonth(), current.getDate()).getTime();
  const yesterday = new Date(
    current.getFullYear(),
    current.getMonth(),
    current.getDate() - 1,
  ).getTime();
  const week = new Date(current.getFullYear(), current.getMonth(), current.getDate() - 7).getTime();
  const groups = new Map<ThreadDateGroup, AvrelThreadSummary[]>();
  const sorted = threads
    .map((thread, index) => ({ thread, index, time: timestamp(thread.updatedAt) }))
    .sort((a, b) => {
      const at = Number.isNaN(a.time) ? -Infinity : a.time;
      const bt = Number.isNaN(b.time) ? -Infinity : b.time;
      return at === bt ? a.index - b.index : bt > at ? 1 : -1;
    });
  for (const { thread, time } of sorted) {
    const label: ThreadDateGroup = Number.isNaN(time)
      ? "Older"
      : time >= today
        ? "Today"
        : time >= yesterday
          ? "Yesterday"
          : time >= week
            ? "Previous 7 Days"
            : "Older";
    const list = groups.get(label);
    if (list) list.push(thread);
    else groups.set(label, [thread]);
  }
  return GROUPS.flatMap((label) => {
    const list = groups.get(label);
    return list ? [{ label, threads: list }] : [];
  });
}

const statusLabels: Record<NonNullable<AvrelThreadSummary["status"]>, string | null> = {
  idle: null,
  running: "Running",
  awaiting_input: "Needs input",
  error: "Error",
};

export const ThreadSidebar = forwardRef<HTMLElement, ThreadSidebarProps>(function ThreadSidebar(
  {
    threads,
    activeId,
    onSelect,
    onCreate,
    onDelete,
    searchable = true,
    collapsed: collapsedProp,
    defaultCollapsed = false,
    onCollapsedChange,
    loading = false,
    error = null,
    onRetry,
    headerSlot,
    footerSlot,
    now,
    mobileOpen: mobileOpenProp,
    onMobileOpenChange,
    className,
    ...rest
  },
  ref,
) {
  const mobile = useMediaQuery("(max-width: 767px)");
  const [collapsed, setCollapsed] = useControllableState(
    collapsedProp,
    defaultCollapsed,
    onCollapsedChange,
  );
  const [mobileOpen, setMobileOpen] = useControllableState(
    mobileOpenProp,
    false,
    onMobileOpenChange,
  );
  const [query, setQuery] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  // Resolve local calendar dates after hydration to avoid server/client timezone mismatches.
  const [clientNow, setClientNow] = useState<number | null>(null);
  useEffect(() => {
    if (now !== undefined) return;
    const update = () => setClientNow(Date.now());
    update();
    const timer = setInterval(update, 60_000);
    return () => clearInterval(timer);
  }, [now]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return normalized
      ? threads.filter((thread) => thread.title.toLocaleLowerCase().includes(normalized))
      : threads;
  }, [threads, query]);

  const groups = useMemo(() => {
    const reference = now ?? clientNow;
    if (reference === null) {
      return filtered.length > 0 ? [{ label: "Conversations", threads: [...filtered] }] : [];
    }
    return groupThreadsByDate(filtered, reference);
  }, [filtered, now, clientNow]);

  const ordered = useMemo(() => groups.flatMap((group) => group.threads), [groups]);
  const tabStop =
    (focusedId && ordered.some((thread) => thread.id === focusedId) ? focusedId : null) ??
    (activeId && ordered.some((thread) => thread.id === activeId) ? activeId : null) ??
    ordered[0]?.id;

  const focusThread = (id: string | undefined) => {
    if (!id) return;
    setFocusedId(id);
    const buttons = listRef.current?.querySelectorAll<HTMLButtonElement>("[data-thread-select]");
    for (const button of buttons ?? []) {
      if (button.dataset.threadSelect === id) {
        button.focus();
        break;
      }
    }
  };

  const onListKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    const target = event.target as HTMLElement;
    const id = target.dataset.threadSelect;
    if (id === undefined) return;
    const index = ordered.findIndex((thread) => thread.id === id);
    let next: number | undefined;
    if (event.key === "ArrowDown") next = Math.min(ordered.length - 1, index + 1);
    else if (event.key === "ArrowUp") next = Math.max(0, index - 1);
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = ordered.length - 1;
    else if (event.key === "Delete" && onDelete) {
      event.preventDefault();
      setDeleteError(null);
      setDeleteId(id);
      return;
    }
    if (next !== undefined) {
      event.preventDefault();
      focusThread(ordered[next]?.id);
    }
  };

  const confirmDelete = async (id: string) => {
    if (!onDelete || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDelete(id);
      setDeleteId(null);
      const index = ordered.findIndex((thread) => thread.id === id);
      const neighbor = ordered[index + 1] ?? ordered[index - 1];
      setFocusedId(neighbor?.id ?? null);
      requestAnimationFrame(() => {
        if (neighbor) focusThread(neighbor.id);
        else searchRef.current?.focus();
      });
    } catch (reason) {
      setDeleteError(reason instanceof Error ? reason.message : "Unable to delete conversation.");
    } finally {
      setDeleting(false);
    }
  };

  const select = (id: string) => {
    onSelect(id);
    if (mobile) setMobileOpen(false);
  };
  const create = () => {
    onCreate();
    if (mobile) setMobileOpen(false);
  };

  const content = (
    <>
      <div className="avrel-thread-sidebar__header">
        <div className="avrel-thread-sidebar__heading">{headerSlot ?? "Conversations"}</div>
        {!mobile ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Collapse conversations"
            aria-expanded={true}
            onClick={() => setCollapsed(true)}
          >
            <Icon name="sidebar" />
          </Button>
        ) : null}
      </div>

      <Button className="avrel-thread-sidebar__new" onClick={create}>
        <Icon name="plus" />
        New conversation
      </Button>

      {searchable ? (
        <div className="avrel-thread-sidebar__search">
          <Icon name="search" size={16} className="avrel-thread-sidebar__search-icon" />
          <Input
            ref={searchRef}
            className="avrel-thread-sidebar__search-input"
            type="search"
            aria-label="Search conversations"
            placeholder="Search conversations"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "ArrowDown" && ordered.length > 0) {
                event.preventDefault();
                focusThread(ordered[0]?.id);
              } else if (event.key === "Escape" && query) {
                event.stopPropagation();
                setQuery("");
              }
            }}
          />
        </div>
      ) : null}

      <div ref={listRef} className="avrel-thread-sidebar__list" aria-busy={loading || undefined}>
        {loading ? (
          <div className="avrel-thread-sidebar__loading" role="status">
            <span className="avrel-visually-hidden">Loading conversations…</span>
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="avrel-skeleton" aria-hidden="true" />
            ))}
          </div>
        ) : error ? (
          <div className="avrel-thread-sidebar__error" role="alert">
            <span>{error}</span>
            {onRetry ? (
              <Button size="sm" onClick={onRetry}>
                Retry
              </Button>
            ) : null}
          </div>
        ) : ordered.length === 0 ? (
          <p className="avrel-thread-sidebar__empty" role="status">
            {query.trim() ? "No conversations match your search." : "No conversations yet."}
          </p>
        ) : (
          groups.map((group) => (
            <div className="avrel-thread-sidebar__group" key={group.label}>
              <div className="avrel-thread-sidebar__group-label">{group.label}</div>
              <ul className="avrel-thread-sidebar__items">
                {group.threads.map((thread) => {
                  const active = thread.id === activeId;
                  const status = thread.status ? statusLabels[thread.status] : null;
                  return (
                    <li
                      key={thread.id}
                      className="avrel-thread-sidebar__item"
                      data-active={active ? "true" : "false"}
                    >
                      <button
                        type="button"
                        className="avrel-thread-sidebar__select"
                        data-thread-select={thread.id}
                        aria-current={active ? "page" : undefined}
                        tabIndex={thread.id === tabStop ? 0 : -1}
                        onKeyDown={onListKeyDown}
                        onFocus={() => setFocusedId(thread.id)}
                        onClick={() => select(thread.id)}
                      >
                        <span className="avrel-thread-sidebar__title" title={thread.title}>
                          {thread.title || "Untitled conversation"}
                        </span>
                        {status ? (
                          <span
                            className="avrel-thread-sidebar__status"
                            data-status={thread.status}
                            title={status}
                          >
                            <span className="avrel-visually-hidden">{status}</span>
                          </span>
                        ) : null}
                        {thread.unread ? (
                          <span className="avrel-thread-sidebar__unread">
                            <span className="avrel-visually-hidden">Unread</span>
                          </span>
                        ) : null}
                      </button>
                      {onDelete ? (
                        <Popover
                          open={deleteId === thread.id}
                          onOpenChange={(open) => {
                            setDeleteId(open ? thread.id : null);
                            setDeleteError(null);
                          }}
                        >
                          <PopoverTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="avrel-thread-sidebar__delete"
                              aria-label={`Delete ${thread.title || "Untitled conversation"}`}
                              title={`Delete ${thread.title || "Untitled conversation"}`}
                              tabIndex={thread.id === tabStop ? 0 : -1}
                            >
                              <Icon name="trash" size={14} />
                            </Button>
                          </PopoverTrigger>
                          <PopoverContent aria-label="Delete conversation">
                            <p className="avrel-thread-sidebar__confirm">
                              Delete “{thread.title || "Untitled conversation"}”? This cannot be
                              undone.
                            </p>
                            {deleteError ? (
                              <p className="avrel-thread-sidebar__error" role="alert">
                                {deleteError}
                              </p>
                            ) : null}
                            <div className="avrel-thread-sidebar__confirm-actions">
                              <PopoverClose asChild>
                                <Button size="sm" disabled={deleting}>
                                  Cancel
                                </Button>
                              </PopoverClose>
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={deleting}
                                onClick={() => void confirmDelete(thread.id)}
                              >
                                {deleting ? "Deleting…" : "Delete"}
                              </Button>
                            </div>
                          </PopoverContent>
                        </Popover>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))
        )}
      </div>
      {footerSlot ? <div className="avrel-thread-sidebar__footer">{footerSlot}</div> : null}
    </>
  );

  const state = mobile
    ? "mobile-drawer"
    : collapsed
      ? "collapsed"
      : loading
        ? "loading"
        : error
          ? "error"
          : query.trim() && ordered.length === 0
            ? "empty-search"
            : "expanded";

  if (mobile) {
    return (
      <aside
        {...rest}
        ref={ref}
        className={cn("avrel-thread-sidebar", className)}
        data-avrel-component="thread-sidebar"
        data-state={state}
      >
        <Dialog open={mobileOpen} onOpenChange={setMobileOpen}>
          <DialogTrigger asChild>
            <Button
              variant="ghost"
              className="avrel-thread-sidebar__mobile-trigger"
              aria-label="Open conversations"
            >
              <Icon name="sidebar" />
              <span>Conversations</span>
              <Icon name="chevronDown" size={16} className="avrel-thread-sidebar__mobile-chevron" />
            </Button>
          </DialogTrigger>
          <DialogContent variant="drawer" closeLabel="Close conversations">
            <DialogTitle className="avrel-visually-hidden">Conversations</DialogTitle>
            <DialogDescription className="avrel-visually-hidden">
              Search, create, or switch between conversations.
            </DialogDescription>
            <nav aria-label="Conversations" className="avrel-thread-sidebar__panel">
              {content}
            </nav>
          </DialogContent>
        </Dialog>
      </aside>
    );
  }

  return (
    <aside
      {...rest}
      ref={ref}
      className={cn("avrel-thread-sidebar", className)}
      data-avrel-component="thread-sidebar"
      data-state={state}
    >
      <nav aria-label="Conversations" className="avrel-thread-sidebar__panel">
        {collapsed ? (
          <div className="avrel-thread-sidebar__rail">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Expand conversations"
              aria-expanded={false}
              onClick={() => setCollapsed(false)}
            >
              <Icon name="sidebar" />
            </Button>
            <Button variant="ghost" size="icon" aria-label="New conversation" onClick={create}>
              <Icon name="plus" />
            </Button>
          </div>
        ) : (
          content
        )}
      </nav>
    </aside>
  );
});
