import { Button, Card, Typography } from "antd";
import { Link } from "react-router-dom";
import { useSession } from "../session";

export function HomePage() {
  const { user } = useSession();
  const name = user ? `${user.firstName} ${user.lastName}` : "there";

  return (
    <Card title={`Welcome, ${name}`}>
      <Typography.Paragraph>
        A no-code, agent-assisted workspace for exploring warehouse data and building SQL
        transforms.
      </Typography.Paragraph>
      <Link to="/warehouse">
        <Button type="primary">Explore the warehouse</Button>
      </Link>
    </Card>
  );
}
