import { Sidebar } from "@/components/shell/Sidebar";
import { BackendAlert } from "@/components/shell/BackendAlert";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <BackendAlert />
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-10 py-8">{children}</main>
      </div>
    </div>
  );
}
