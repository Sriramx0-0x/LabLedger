import { redirect } from "next/navigation";

/** The site opens on sign-in. /login sends anyone already signed in to their own page. */
export default function Home() {
  redirect("/login");
}
