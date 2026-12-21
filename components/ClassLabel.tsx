import { classIconIndex } from "@/lib/classIcons";

export default function ClassLabel({ name }: { name: string }) {
  const index = classIconIndex(name);
  return (
    <span className="class-label">
      <span
        aria-hidden="true"
        className="class-icon"
        style={{ maskPosition: `${index % 4 * 100 / 3}% ${Math.floor(index / 4) * 50}%` }}
      />
      {name}
    </span>
  );
}
