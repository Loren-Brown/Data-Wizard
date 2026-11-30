/**
 * Data quality pieces for the Warehouse Explorer: the right-click Evaluate
 * menu, spinners while checks run, colour dots, status tags, and the hover
 * details. They read and update the shared quality cache (QualityContext).
 *
 * Colours (SPEC): 0 → green, above 0 and below 5 → yellow, 5 or more → red.
 */
import { useEffect, type ReactNode } from "react";
import { Badge, Descriptions, Dropdown, Flex, List, Popover, Space, Spin, Tag, Typography } from "antd";
import type { ColumnQuality } from "../../services/data-quality/types.ts";
import { useQuality, type QualityTarget } from "../../state/QualityContext.tsx";

/** Colour band of a status. */
export type QualityColor = "green" | "yellow" | "red";

/**
 * Colour for a column status.
 * @param status - 0–5 status.
 */
export function qualityColor(status: number): QualityColor {
  if (status <= 0) return "green";
  if (status >= 5) return "red";
  return "yellow";
}

/**
 * Formats an attribute value for the details list.
 * @param value - Attribute value.
 */
function formatAttribute(value: unknown): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

/**
 * The hover details for a column: status, check time, and active issues.
 * @param props - The column's quality.
 * @param props.quality - Cached result.
 */
export function QualityDetails({ quality }: { quality: ColumnQuality }): React.JSX.Element {
  const issues = quality.issues.filter((issue) => issue.status === "active");
  return (
    <Flex vertical gap="small" style={{ maxWidth: 360 }}>
      <Space>
        <Tag color={qualityColor(quality.status)}>Quality {quality.status} / 5</Tag>
        <Typography.Text type="secondary">Checked {new Date(quality.evaluatedAt).toLocaleString()}</Typography.Text>
      </Space>
      {issues.length === 0 ? (
        <Typography.Text>No issues found.</Typography.Text>
      ) : (
        <List
          size="small"
          dataSource={issues}
          renderItem={(issue) => (
            <List.Item key={issue.id}>
              <Flex vertical gap={2}>
                <Space>
                  <Typography.Text strong>{issue.name}</Typography.Text>
                  <Tag>+{issue.weight}</Tag>
                </Space>
                <Typography.Text type="secondary">{issue.description}</Typography.Text>
                {Object.keys(issue.attributes).length > 0 && (
                  <Descriptions
                    size="small"
                    column={1}
                    items={Object.entries(issue.attributes).map(([key, value]) => ({
                      key,
                      label: key,
                      children: formatAttribute(value),
                    }))}
                  />
                )}
              </Flex>
            </List.Item>
          )}
        />
      )}
    </Flex>
  );
}

/**
 * Wraps content in a right-click menu with a single Evaluate item.
 * @param props - Content and action.
 * @param props.children - What to right-click.
 * @param props.onEvaluate - Called when Evaluate is chosen.
 */
export function EvaluateMenu({ children, onEvaluate }: { children: ReactNode; onEvaluate: () => void }): React.JSX.Element {
  return (
    <Dropdown
      trigger={["contextMenu"]}
      menu={{
        items: [{ key: "evaluate", label: "Evaluate" }],
        onClick: ({ domEvent }) => {
          domEvent.stopPropagation();
          onEvaluate();
        },
      }}
    >
      {/* A wrapper element receives the contextmenu event. */}
      <span>{children}</span>
    </Dropdown>
  );
}

/**
 * A table's tree title: right-click → Evaluate (every column), with a spinner while it runs.
 * @param props - Table and name.
 * @param props.target - The table.
 * @param props.name - Text to show.
 */
export function TableQualityTitle({ target, name }: { target: QualityTarget; name: string }): React.JSX.Element {
  const quality = useQuality();
  const pending = quality.isPending(target);
  return (
    <EvaluateMenu
      onEvaluate={() => {
        quality.evaluateTable(target);
      }}
    >
      <Space size={4}>
        {name}
        {pending && <Spin size="small" aria-label={`Evaluating ${name}`} />}
      </Space>
    </EvaluateMenu>
  );
}

/**
 * A column label (Sample header or Columns row): right-click → Evaluate, a
 * spinner while a check covering it runs, and once checked a colour dot whose
 * hover shows the details.
 * @param props - Table and column.
 * @param props.target - The table.
 * @param props.column - Column name.
 */
export function ColumnQualityLabel({ target, column }: { target: QualityTarget; column: string }): React.JSX.Element {
  const quality = useQuality();
  const result = quality.columnsFor(target)?.[column];
  const pending = quality.isPending(target, column);
  const label = (
    <Space size={4} data-quality-column={column} data-quality-color={result ? qualityColor(result.status) : undefined}>
      {result && <Badge color={qualityColor(result.status)} aria-label={`Quality ${String(result.status)} of 5`} />}
      {column}
      {pending && <Spin size="small" aria-label={`Evaluating ${column}`} />}
    </Space>
  );
  return (
    <EvaluateMenu
      onEvaluate={() => {
        quality.evaluateColumn(target, column);
      }}
    >
      {result ? (
        <Popover title={`${column}: data quality`} content={<QualityDetails quality={result} />}>
          {label}
        </Popover>
      ) : (
        label
      )}
    </EvaluateMenu>
  );
}

/**
 * The status tag for the Columns tab: the colour and score, or "Not checked".
 * @param props - Table and column.
 * @param props.target - The table.
 * @param props.column - Column name.
 */
export function ColumnQualityTag({ target, column }: { target: QualityTarget; column: string }): React.JSX.Element {
  const result = useQuality().columnsFor(target)?.[column];
  if (!result) return <Typography.Text type="secondary">Not checked</Typography.Text>;
  return <Tag color={qualityColor(result.status)}>{result.status} / 5</Tag>;
}

/**
 * Loads a table's stored quality results once, when it's shown.
 * @param target - The table.
 */
export function useLoadQuality(target: QualityTarget): void {
  const { loadTable } = useQuality();
  const { warehouseId, schema, table } = target;
  useEffect(() => {
    loadTable({ warehouseId, schema, table });
  }, [loadTable, warehouseId, schema, table]);
}
