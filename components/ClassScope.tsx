import { getClasses } from "@/lib/class-data";
import { ClassProvider } from "./ClassLabel";

export default async function ClassScope({ children }: { children: React.ReactNode }) {
  const classes = await getClasses();
  return <ClassProvider classes={classes.filter(c => c.enabled)}>{children}</ClassProvider>;
}
