'use client';

import dynamic from 'next/dynamic';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import type {
  CoordinationGraphData,
  CoordinationGraphLegendItem,
  CoordinationGraphLink,
  CoordinationGraphNode,
} from '@/lib/coordination-graph';
import { formatScore } from '@/lib/format';

const GRAPH_HEIGHT_PX = 420;
const LINK_WIDTH_SCALE = 5;
// react-force-graph draws a node with radius 4 by default
const NODE_RADIUS = 4;
const LABEL_FONT_SIZE_PX = 12;
const LABEL_GAP_PX = 2;

type PositionedNode = CoordinationGraphNode & { x?: number; y?: number };

type ThemeColors = {
  foreground: string;
  mutedForeground: string;
  fontFamily: string;
};

const ForceGraph2D = dynamic(
  () =>
    import('react-force-graph-2d') as Promise<{
      default: React.ComponentType<{
        graphData: Pick<CoordinationGraphData, 'nodes' | 'links'>;
        width: number;
        height: number;
        nodeColor: (node: PositionedNode) => string;
        nodeLabel: string;
        nodeCanvasObjectMode: () => 'after';
        nodeCanvasObject: (
          node: PositionedNode,
          context: CanvasRenderingContext2D,
          globalScale: number,
        ) => void;
        linkWidth: (link: CoordinationGraphLink) => number;
        linkLabel: (link: CoordinationGraphLink) => string;
      }>;
    }>,
  { ssr: false },
);

type CoordinationGraphProps = {
  graphData: CoordinationGraphData;
};

function formatLinkLabel(link: CoordinationGraphLink) {
  return `Скор: ${link.value.toFixed(2)}`;
}

function calculateLinkWidth(link: CoordinationGraphLink) {
  return link.value * LINK_WIDTH_SCALE;
}

function drawNodeLabelAfterNode() {
  return 'after' as const;
}

// The canvas cannot use CSS classes, so the theme colours are read from the page once
function readThemeColors(element: HTMLElement): ThemeColors {
  const styles = getComputedStyle(element);
  return {
    foreground: styles.getPropertyValue('--foreground').trim(),
    mutedForeground: styles.getPropertyValue('--muted-foreground').trim(),
    fontFamily: styles.fontFamily,
  };
}

export function CoordinationGraph({ graphData }: CoordinationGraphProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [themeColors, setThemeColors] = useState<ThemeColors | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }

    setThemeColors(readThemeColors(container));
    const updateWidth = () => {
      setContainerWidth(Math.floor(container.getBoundingClientRect().width));
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(container);

    return () => {
      observer.disconnect();
    };
  }, []);

  // ForceGraph2D mutates node/link objects in place during simulation
  const clonedGraphData = useMemo(
    () => ({
      nodes: graphData.nodes.map((node) => ({ ...node })),
      links: graphData.links.map((link) => ({ ...link })),
    }),
    [graphData],
  );

  const isReadyToDraw = containerWidth > 0 && themeColors !== null;

  function pickNodeColor(node: PositionedNode) {
    return node.color ?? themeColors?.mutedForeground ?? '';
  }

  // Dividing by the zoom keeps the name the same size on screen at any zoom level
  function drawNodeLabel(
    node: PositionedNode,
    context: CanvasRenderingContext2D,
    globalScale: number,
  ) {
    const { x, y } = node;
    const hasPosition = x !== undefined && y !== undefined;
    if (!hasPosition || !themeColors) {
      return;
    }

    context.font = `${LABEL_FONT_SIZE_PX / globalScale}px ${themeColors.fontFamily}`;
    context.textAlign = 'center';
    context.textBaseline = 'top';
    context.fillStyle = themeColors.foreground;
    context.fillText(node.name, x, y + NODE_RADIUS + LABEL_GAP_PX / globalScale);
  }

  return (
    <div ref={containerRef} className="w-full overflow-hidden">
      {isReadyToDraw ? (
        <ForceGraph2D
          graphData={clonedGraphData}
          width={containerWidth}
          height={GRAPH_HEIGHT_PX}
          nodeColor={pickNodeColor}
          nodeLabel="name"
          nodeCanvasObjectMode={drawNodeLabelAfterNode}
          nodeCanvasObject={drawNodeLabel}
          linkWidth={calculateLinkWidth}
          linkLabel={formatLinkLabel}
        />
      ) : (
        <div className="flex h-[420px] items-center justify-center text-muted-foreground">
          Завантаження графа...
        </div>
      )}
    </div>
  );
}

export function CoordinationGraphLegend({ items }: { items: CoordinationGraphLegendItem[] }) {
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item) => (
        <li key={item.findingId} className="flex items-center gap-2 text-sm">
          <span
            aria-hidden
            className="size-3 shrink-0 rounded-full"
            style={{ backgroundColor: item.color }}
          />
          <span className="min-w-0 flex-1">{item.memberNames.join(', ')}</span>
          <Badge variant="secondary">Скор: {formatScore(item.score)}</Badge>
        </li>
      ))}
    </ul>
  );
}
