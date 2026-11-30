import { redirect } from "next/navigation";

/** The ERP has no public marketing page: the first screen is the sign-in. */
export default function Home() {
  redirect("/login");
}
