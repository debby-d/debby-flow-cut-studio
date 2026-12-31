import { SquarePen, Trash2, PanelLeftClose, MessageSquare } from "lucide-react";
import type { Project } from "../types";

interface ChatSidebarProps {
  projects: Project[];
  activeProjectId: string;
  isOpen: boolean;
  onCloseMobile: () => void;
  onCollapseDesktop: () => void;
  onNewChat: () => void;
  onSelectProject: (project: Project) => void;
  onDeleteProject: (projectId: string) => void;
}

export function ChatSidebar({
  projects,
  activeProjectId,
  isOpen,
  onCloseMobile,
  onCollapseDesktop,
  onNewChat,
  onSelectProject,
  onDeleteProject,
}: ChatSidebarProps) {
  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-black/60 md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed md:static inset-y-0 left-0 z-40 w-[260px] shrink-0 bg-[#0F1216] border-r border-[#232832] flex flex-col transition-transform duration-200 md:transition-none ${
          isOpen ? "translate-x-0 md:flex" : "-translate-x-full md:hidden"
        }`}
      >
        {/* Top bar */}
        <div className="h-14 px-3.5 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              onCloseMobile();
            }}
            className="font-display text-sm font-semibold tracking-tight text-[#F1F3F5] hover:text-[#E5A93C] transition-colors cursor-pointer"
          >
            FlowCut Studio
          </button>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => {
                onNewChat();
                onCloseMobile();
              }}
              aria-label="New chat"
              title="New chat"
              className="p-1.5 rounded-lg text-[#8C95A6] hover:text-[#F1F3F5] hover:bg-[#171B22] transition-colors cursor-pointer"
            >
              <SquarePen className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                onCollapseDesktop();
                onCloseMobile();
              }}
              aria-label="Close sidebar"
              title="Close sidebar"
              className="p-1.5 rounded-lg text-[#8C95A6] hover:text-[#F1F3F5] hover:bg-[#171B22] transition-colors cursor-pointer"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* History list */}
        <div className="flex-1 overflow-y-auto px-2 pb-4 pt-1 space-y-0.5">
          {projects.length === 0 ? (
            <p className="px-3 py-6 text-xs text-[#667085]">
              Your video chats will appear here.
            </p>
          ) : (
            <>
              <p className="px-2.5 pt-1 pb-1.5 text-[11px] font-medium text-[#667085]">
                Recents
              </p>
              {projects.map((proj) => {
                const isActive = proj.id === activeProjectId;
                return (
                  <div
                    key={proj.id}
                    className={`group flex items-center gap-1 rounded-lg px-2.5 py-2 transition-colors ${
                      isActive
                        ? "bg-[#171B22] text-[#F1F3F5]"
                        : "text-[#8C95A6] hover:bg-[#14181F] hover:text-[#F1F3F5]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProject(proj);
                        onCloseMobile();
                      }}
                      className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-65" />
                      <span className="text-xs truncate">{proj.title || "Untitled video"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteProject(proj.id);
                      }}
                      aria-label={`Delete ${proj.title}`}
                      className="p-1 rounded text-[#667085] hover:text-red-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </>
          )}
        </div>
      </aside>
    </>
  );
}
