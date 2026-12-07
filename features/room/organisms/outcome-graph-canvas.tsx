"use client";

import "@xyflow/react/dist/style.css";
import {
  Background,
  Controls,
  type Edge,
  Handle,
  type Node,
  type NodeChangeset,
  type NodeProps,
  Position,
  ReactFlow,
  type ReactFlowInstance,
} from "@xyflow/react";
import { useTranslations } from "next-intl";
import {
  type MouseEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { GRAPH_ROOT_ID, type GraphResponse } from "@/contracts/outcome-graph";
import { cn } from "@/lib/utils";
import {
  GRAPH_CARD_HEIGHT,
  GRAPH_CARD_WIDTH,
  GRAPH_ROOT_POSITION,
} from "../logic/outcome-graph-layout";
import {
  GraphCardBody,
  GraphRootBody,
  graphCardSelectedClass,
  graphCardSurfaceClass,
  useGraphCardLabel,
} from "../molecules/graph-card-body";

type Select = (id: string, add: boolean) => void;
type CardNodeData = {
  graph: GraphResponse;
  index: number;
  selected: boolean;
  onSelect: Select;
  /** キーボードでカードへ移ったとき、そのカードを画面の中へ寄せる。 */
  onFocusCard: (id: string) => void;
};
type CardNode = Node<CardNodeData, "card">;

const hiddenHandle = { opacity: 0, pointerEvents: "none" } as const;

/** キャンバスの上のカード。選ぶのは中のボタンで、キーボードでも選べる。 */
function CardNodeView({ id, data }: NodeProps<CardNode>) {
  const t = useTranslations("app.outcomeGraph");
  const labelOf = useGraphCardLabel();
  const card = data.index >= 0 ? data.graph.cards[data.index] : undefined;
  return (
    <>
      {card ? (
        <Handle
          type="target"
          position={Position.Left}
          isConnectable={false}
          style={hiddenHandle}
        />
      ) : null}
      <button
        type="button"
        aria-label={card ? labelOf(card, data.index + 1) : t("root")}
        aria-pressed={data.selected}
        onFocus={(event) => {
          if (event.currentTarget.matches(":focus-visible"))
            data.onFocusCard(id);
        }}
        onClick={(event: MouseEvent) =>
          data.onSelect(id, event.metaKey || event.ctrlKey || event.shiftKey)
        }
        className={cn(
          graphCardSurfaceClass,
          "block cursor-pointer shadow-tool",
          data.selected && graphCardSelectedClass,
        )}
      >
        {card ? (
          <GraphCardBody card={card} number={data.index + 1} />
        ) : (
          <GraphRootBody source={data.graph.source} />
        )}
      </button>
      <Handle
        type="source"
        position={Position.Right}
        isConnectable={false}
        style={hiddenHandle}
      />
    </>
  );
}
const nodeTypes = { card: CardNodeView };

function buildNodes(
  graph: GraphResponse,
  selected: readonly string[],
  onSelect: Select,
  onFocusCard: (id: string) => void,
): CardNode[] {
  const root: CardNode = {
    id: GRAPH_ROOT_ID,
    type: "card",
    position: { ...GRAPH_ROOT_POSITION },
    draggable: false,
    data: {
      graph,
      index: -1,
      selected: selected.includes(GRAPH_ROOT_ID),
      onSelect,
      onFocusCard,
    },
  };
  return [
    root,
    ...graph.cards.map(
      (card, index): CardNode => ({
        id: card.id,
        type: "card",
        position: { x: card.x, y: card.y },
        data: {
          graph,
          index,
          selected: selected.includes(card.id),
          onSelect,
          onFocusCard,
        },
      }),
    ),
  ];
}

/**
 * カードを置いたキャンバス。線は親から子へ引き、選んだカードで AI に渡る経路の線だけを選択の青にする。
 * 位置は動かし終えたときに保存する。
 */
export function OutcomeGraphCanvas({
  graph,
  selected,
  path,
  onSelect,
  onMove,
}: {
  graph: GraphResponse;
  selected: readonly string[];
  path: ReadonlySet<string>;
  onSelect: Select;
  onMove: (cardId: string, x: number, y: number) => void;
}) {
  const t = useTranslations("app.outcomeGraph");
  const flow = useRef<ReactFlowInstance<CardNode> | null>(null);
  // キーボードで移ったカードを、見えていなければ画面の中へ寄せる。
  const onFocusCard = useCallback((id: string) => {
    const instance = flow.current;
    const node = instance?.getNode(id);
    if (!instance || !node) return;
    void instance.setCenter(
      node.position.x + GRAPH_CARD_WIDTH / 2,
      node.position.y + GRAPH_CARD_HEIGHT / 2,
      { zoom: instance.getZoom(), duration: 200 },
    );
  }, []);
  const [nodes, setNodes] = useState(() =>
    buildNodes(graph, selected, onSelect, onFocusCard),
  );
  // 読み直した結果を、ブラウザが測った大きさを残したまま重ねる。動かしている最中のカードは位置を動かさない。
  useEffect(() => {
    setNodes((current) => {
      const previous = new Map(current.map((node) => [node.id, node]));
      return buildNodes(graph, selected, onSelect, onFocusCard).map((node) => {
        const before = previous.get(node.id);
        if (!before) return node;
        return {
          ...before,
          data: node.data,
          position: before.dragging ? before.position : node.position,
        };
      });
    });
  }, [graph, selected, onSelect, onFocusCard]);
  // 自分が置いたばかりのカード（増えたカードを、その後に選んだ）を画面の中へ寄せる。
  // 増えるのと選ぶのは別の描画で起きるので、増えたカードを覚えておく。
  const count = useRef(graph.cards.length);
  const newest = useRef<string | null>(null);
  useEffect(() => {
    if (graph.cards.length > count.current)
      newest.current = graph.cards.at(-1)?.id ?? null;
    count.current = graph.cards.length;
    const target = graph.cards.find((card) => card.id === newest.current);
    if (!target || selected.length !== 1 || selected[0] !== target.id) return;
    newest.current = null;
    void flow.current?.setCenter(
      target.x + GRAPH_CARD_WIDTH / 2,
      target.y + GRAPH_CARD_HEIGHT / 2,
      { zoom: flow.current.getZoom(), duration: 300 },
    );
  }, [graph.cards, selected]);
  const edges = useMemo(
    () =>
      graph.cards.flatMap((card) =>
        card.parents.map((parent): Edge => {
          const onPath = path.has(card.id) && path.has(parent);
          return {
            id: `${parent}->${card.id}`,
            source: parent,
            target: card.id,
            selectable: false,
            focusable: false,
            zIndex: onPath ? 1 : 0,
            style: {
              stroke: onPath
                ? "var(--color-state-select)"
                : "var(--color-line-strong)",
              strokeWidth: onPath ? 2.5 : 1.5,
            },
          };
        }),
      ),
    [graph.cards, path],
  );
  return (
    <ReactFlow<CardNode>
      aria-label={t("canvasLabel")}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      onInit={(instance) => {
        flow.current = instance;
      }}
      onNodesChange={(changes: NodeChangeset<CardNode>) =>
        setNodes((current) => changes.applyTo(current))
      }
      onNodeDragStop={(_event, node) => {
        if (node.id !== GRAPH_ROOT_ID)
          onMove(node.id, node.position.x, node.position.y);
      }}
      nodesConnectable={false}
      elementsSelectable={false}
      nodesFocusable={false}
      edgesFocusable={false}
      zoomOnDoubleClick={false}
      minZoom={0.3}
      maxZoom={1.5}
      fitView
      fitViewOptions={{ maxZoom: 1, minZoom: 0.75 }}
      forceColorMode="light"
      ariaLabelConfig={{
        "controls.ariaLabel": t("controls.label"),
        "controls.zoomIn.ariaLabel": t("controls.zoomIn"),
        "controls.zoomOut.ariaLabel": t("controls.zoomOut"),
        "controls.fitView.ariaLabel": t("controls.fitView"),
      }}
      className="bg-canvas"
    >
      <Background gap={24} size={1.5} />
      <Controls showInteractive={false} position="bottom-left" />
    </ReactFlow>
  );
}
