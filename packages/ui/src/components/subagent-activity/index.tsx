"use client";

import { cn } from "../../lib/cn.js";
import { Icon, type IconName } from "../../primitives/icons.js";

import {
  forwardRef,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
} from "react";

import type { AvrelElementProps } from "../../lib/interaction.js";
import { type StatusTone } from "../../primitives/surface.js";

export type AvrelSubagentStatus = "spawned" | "running" | "completed" | "failed";

export interface AvrelSubagentNode {
  id: string;
  name: string;
  status: AvrelSubagentStatus;
  /** Run that owns this subagent's execution. */
  child_run_id?: string;
  /** Run that spawned this subagent. */
  parent_run_id?: string | null;
  summary?: string | null;
  toolCount?: number;
  children?: readonly AvrelSubagentNode[];
}

export interface SubagentActivityProps extends AvrelElementProps {
  subagents: readonly AvrelSubagentNode[];
  title?: string;
  maxDepth?: number;
  defaultExpandedIds?: readonly string[];
  onSelectSubagent?: (subagentId: string) => void;
}

const STATUS: Record<AvrelSubagentStatus, { label: string; tone: StatusTone }> = {
  spawned: { label: "Spawned", tone: "neutral" },
  running: { label: "Running", tone: "running" },
  completed: { label: "Completed", tone: "success" },
  failed: { label: "Failed", tone: "error" },
};

function agentIcon(node: AvrelSubagentNode): IconName {
  const name = node.name.toLowerCase();
  if (/research|search|web/.test(name)) return "globe";
  if (/extract|summar|document|read/.test(name)) return "extract";
  if (/code|implement|develop|engineer/.test(name)) return "code";
  if (/test|review|verify/.test(name)) return "flask";
  if (/writ|edit|draft/.test(name)) return "edit";
  if (/mail|message/.test(name)) return "mail";
  const fallback: readonly IconName[] = ["bot", "terminal", "books", "git"];
  let hash = 0;
  for (const char of node.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return fallback[hash % fallback.length] ?? "bot";
}

const STATUS_ICON: Record<AvrelSubagentStatus, IconName> = {
  spawned: "circle",
  running: "active",
  completed: "checkCircle",
  failed: "xCircle",
};

interface TreeNode {
  node: AvrelSubagentNode;
  children: TreeNode[];
}

function buildTree(subagents: readonly AvrelSubagentNode[]): TreeNode[] {
  const nodes = new Map<string, TreeNode>();
  const parents = new Map<string, string>();

  const collect = (list: readonly AvrelSubagentNode[], parent?: string) => {
    for (const node of list) {
      if (nodes.has(node.id)) continue;
      nodes.set(node.id, { node, children: [] });
      if (parent !== undefined) parents.set(node.id, parent);
      if (node.children) collect(node.children, node.id);
    }
  };
  collect(subagents);

  const byRun = new Map<string, string>();
  for (const [id, tree] of nodes) {
    if (tree.node.child_run_id) byRun.set(tree.node.child_run_id, id);
  }
  for (const [id, tree] of nodes) {
    if (parents.has(id)) continue;
    const parentRun = tree.node.parent_run_id;
    if (!parentRun) continue;
    const parent = byRun.get(parentRun) ?? (nodes.has(parentRun) ? parentRun : undefined);
    if (parent !== undefined && parent !== id) parents.set(id, parent);
  }

  // Break cycles deterministically by promoting the first repeated node to a root.
  for (const id of nodes.keys()) {
    const seen = new Set<string>();
    let current: string | undefined = id;
    while (current !== undefined) {
      if (seen.has(current)) {
        parents.delete(current);
        break;
      }
      seen.add(current);
      current = parents.get(current);
    }
  }

  const roots: TreeNode[] = [];
  for (const [id, tree] of nodes) {
    const parent = parents.get(id);
    const parentNode = parent !== undefined ? nodes.get(parent) : undefined;
    if (parentNode) parentNode.children.push(tree);
    else roots.push(tree);
  }
  return roots;
}

function countDescendants(tree: TreeNode): number {
  return tree.children.reduce((sum, child) => sum + 1 + countDescendants(child), 0);
}

interface Visible {
  tree: TreeNode;
  depth: number;
  parent: string | null;
}

export const SubagentActivity = forwardRef<HTMLElement, SubagentActivityProps>(
  function SubagentActivity(
    {
      subagents,
      title = "Subagents",
      maxDepth = 3,
      defaultExpandedIds,
      onSelectSubagent,
      className,
      ...rest
    },
    ref,
  ) {
    const tree = useMemo(() => buildTree(subagents), [subagents]);
    const limit = Number.isFinite(maxDepth) ? Math.max(1, Math.floor(maxDepth)) : 3;
    const [expanded, setExpanded] = useState<Set<string> | null>(() =>
      defaultExpandedIds ? new Set(defaultExpandedIds) : null,
    );
    const [focused, setFocused] = useState<string | null>(null);
    const [selected, setSelected] = useState<string | null>(null);
    const elements = useRef(new Map<string, HTMLLIElement>());

    const isOpen = (id: string) => expanded === null || expanded.has(id);
    const canExpand = (item: TreeNode, depth: number) => item.children.length > 0 && depth < limit;

    const visible: Visible[] = [];
    const walk = (items: TreeNode[], depth: number, parent: string | null) => {
      for (const item of items) {
        visible.push({ tree: item, depth, parent });
        if (canExpand(item, depth) && isOpen(item.node.id)) {
          walk(item.children, depth + 1, item.node.id);
        }
      }
    };
    walk(tree, 1, null);

    const tabStop =
      focused !== null && visible.some((item) => item.tree.node.id === focused)
        ? focused
        : (visible[0]?.tree.node.id ?? null);

    const toggle = (id: string, next?: boolean) => {
      setExpanded((current) => {
        const base = new Set(current ?? []);
        if (current === null) {
          const all = (items: TreeNode[]) => {
            for (const item of items) {
              base.add(item.node.id);
              all(item.children);
            }
          };
          all(tree);
        }
        const open = next ?? !base.has(id);
        if (open) base.add(id);
        else base.delete(id);
        return base;
      });
    };

    const focus = (id: string | null | undefined) => {
      if (id == null) return;
      setFocused(id);
      elements.current.get(id)?.focus();
    };

    const select = (item: Visible) => {
      const id = item.tree.node.id;
      setSelected(id);
      if (onSelectSubagent) onSelectSubagent(id);
      else if (canExpand(item.tree, item.depth)) toggle(id);
    };

    const onKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
      const target = (event.target as HTMLElement).closest<HTMLElement>('[role="treeitem"]');
      if (!target) return;
      const id = target.getAttribute("data-subagent-id");
      const index = visible.findIndex((item) => item.tree.node.id === id);
      const item = visible[index];
      if (!item) return;
      const nodeId = item.tree.node.id;
      switch (event.key) {
        case "ArrowDown":
          focus(visible[index + 1]?.tree.node.id);
          break;
        case "ArrowUp":
          focus(visible[index - 1]?.tree.node.id);
          break;
        case "ArrowRight":
          if (canExpand(item.tree, item.depth)) {
            if (!isOpen(nodeId)) toggle(nodeId, true);
            else focus(item.tree.children[0]?.node.id);
          }
          break;
        case "ArrowLeft":
          if (canExpand(item.tree, item.depth) && isOpen(nodeId)) toggle(nodeId, false);
          else focus(item.parent);
          break;
        case "Home":
          focus(visible[0]?.tree.node.id);
          break;
        case "End":
          focus(visible[visible.length - 1]?.tree.node.id);
          break;
        case "Enter":
        case " ":
          select(item);
          break;
        default:
          return;
      }
      event.preventDefault();
      event.stopPropagation();
    };

    const renderItems = (items: TreeNode[], depth: number): ReactElement[] =>
      items.map((item, index) => {
        const { node } = item;
        const status = STATUS[node.status];
        const expandable = canExpand(item, depth);
        const open = expandable && isOpen(node.id);
        const hiddenCount = depth >= limit ? countDescendants(item) : 0;
        const tools = node.toolCount ?? 0;
        return (
          <li
            key={node.id}
            ref={(element) => {
              if (element) elements.current.set(node.id, element);
              else elements.current.delete(node.id);
            }}
            role="treeitem"
            aria-level={depth}
            aria-setsize={items.length}
            aria-posinset={index + 1}
            aria-expanded={expandable ? open : undefined}
            aria-selected={selected === node.id}
            aria-label={`${node.name}, ${status.label}, ${tools} ${tools === 1 ? "tool" : "tools"}${node.summary ? `, ${node.summary}` : ""}${hiddenCount ? `, ${hiddenCount} more nested subagents hidden` : ""}`}
            tabIndex={tabStop === node.id ? 0 : -1}
            data-subagent-id={node.id}
            data-status={node.status}
            className="avrel-subagent-activity__item"
            onFocus={(event) => {
              if (event.target === event.currentTarget) setFocused(node.id);
            }}
          >
            {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
            <div
              className="avrel-subagent-activity__row"
              onClick={() => {
                focus(node.id);
                select({ tree: item, depth, parent: null });
              }}
            >
              <span className="avrel-subagent-activity__avatar" aria-hidden="true">
                <Icon name={agentIcon(node)} size={16} />
              </span>
              <div className="avrel-subagent-activity__content">
                <div className="avrel-subagent-activity__line">
                  <span
                    className={cn(
                      "avrel-subagent-activity__name",
                      node.status === "running" && "avrel-shimmer",
                    )}
                  >
                    {node.name}
                  </span>
                  {node.summary ? (
                    <span className="avrel-subagent-activity__summary">{node.summary}</span>
                  ) : null}
                </div>
                {hiddenCount > 0 ? (
                  <div className="avrel-subagent-activity__overflow">
                    +{hiddenCount} more nested {hiddenCount === 1 ? "subagent" : "subagents"} hidden
                  </div>
                ) : null}
              </div>
              <div className="avrel-subagent-activity__right">
                <span className="avrel-subagent-activity__status" data-status={node.status}>
                  <Icon name={STATUS_ICON[node.status]} size={16} />
                  {status.label}
                </span>
                <span className="avrel-subagent-activity__tools">
                  {tools} {tools === 1 ? "tool" : "tools"}
                </span>
                {expandable ? (
                  <span
                    className="avrel-subagent-activity__chevron"
                    aria-hidden="true"
                    onClick={(event) => {
                      event.stopPropagation();
                      focus(node.id);
                      toggle(node.id);
                    }}
                  >
                    <Icon
                      name="chevronRight"
                      size={14}
                      className="avrel-chevron"
                      data-open={open ? "true" : undefined}
                    />
                  </span>
                ) : null}
              </div>
            </div>
            {open ? (
              <ul role="group" className="avrel-subagent-activity__group">
                {renderItems(item.children, depth + 1)}
              </ul>
            ) : null}
          </li>
        );
      });

    const all: AvrelSubagentNode[] = [];
    const flatten = (items: TreeNode[]) => {
      for (const item of items) {
        all.push(item.node);
        flatten(item.children);
      }
    };
    flatten(tree);
    const state =
      all.length === 0
        ? "empty"
        : all.some((n) => n.status === "running" || n.status === "spawned")
          ? "running"
          : all.some((n) => n.status === "failed")
            ? "failed"
            : "completed";

    return (
      <section
        {...rest}
        ref={ref}
        aria-label={rest["aria-label"] ?? title}
        className={cn("avrel-subagent-activity", className)}
        data-avrel-component="subagent-activity"
        data-state={state}
      >
        <div className="avrel-subagent-activity__header">
          {all.length > 0 ? (
            <span className="avrel-subagent-activity__avatar-stack" aria-hidden="true">
              {all.slice(0, 3).map((node) => (
                <span key={node.id} className="avrel-subagent-activity__mini-avatar">
                  <Icon name={agentIcon(node)} size={16} />
                </span>
              ))}
            </span>
          ) : null}
          <h3 className="avrel-panel-title">{title}</h3>
          <span className="avrel-subagent-activity__title">
            {all.length} {all.length === 1 ? "agent" : "agents"}
            {" · "}
            {all.filter((node) => node.status === "running").length} running
          </span>
        </div>
        {tree.length === 0 ? (
          <p className="avrel-panel-text">No subagents yet.</p>
        ) : (
          // The tree delegates keyboard navigation for its focusable tree items.
          <ul
            role="tree"
            aria-label={title}
            className="avrel-subagent-activity__tree"
            onKeyDown={onKeyDown}
          >
            {renderItems(tree, 1)}
          </ul>
        )}
      </section>
    );
  },
);
