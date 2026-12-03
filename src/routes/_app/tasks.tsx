import { createFileRoute } from "@tanstack/react-router";
import { LegacyOperator } from "@/components/legacy-operations/LegacyOperator";
import { TasksBoard } from "@/components/legacy-operations/TasksBoard.jsx";

export const Route = createFileRoute("/_app/tasks")({
  component: () => (
    <LegacyOperator>
      <TasksBoard />
    </LegacyOperator>
  ),
});
