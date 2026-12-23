import { useEffect, useState, useCallback } from "react";
import { Bell, Check, CheckCheck, Trash2 } from "lucide-react";
import { useNavigate, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";

type Notification = {
  id: string;
  type: string;
  title: string;
  body: string | null;
  link: string | null;
  lead_id: string | null;
  read_at: string | null;
  created_at: string;
};

export function NotificationBell() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState<number>();

  const load = useCallback(async () => {
    if (!user) {
      setItems([]);
      return;
    }
    const [latest, unreadCount] = await Promise.all([
      supabase
        .from("notifications")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(30),
      supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .is("read_at", null),
    ]);
    if (!latest.error) setItems(latest.data);
    if (!unreadCount.error) setUnread(unreadCount.count ?? undefined);
  }, [user]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!user) return;
    const channel = supabase
      .channel(`notif-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        },
        () => load(),
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${user.id}`,
        },
        () => load(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, load]);

  const unreadLabel =
    unread === undefined ? "" : unread === 1 ? ", 1 não lida" : `, ${unread} não lidas`;

  const markOne = async (id: string) => {
    await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("id", id);
  };

  const markAll = async () => {
    if (!user) return;
    await supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .is("read_at", null)
      .eq("user_id", user.id);
  };

  const remove = async (id: string) => {
    await supabase.from("notifications").delete().eq("id", id);
    await load();
  };

  const handleClick = async (n: Notification) => {
    if (!n.read_at) await markOne(n.id);
    if (n.link) {
      setOpen(false);
      if (n.type === "bank_operation_update" && n.lead_id) {
        navigate({
          to: "/leads/$id",
          params: { id: n.lead_id },
          search: { tab: "bank-integration" },
        });
      } else {
        navigate({ to: n.link });
      }
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) void load();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative size-11 lg:size-9 text-muted-foreground hover:text-foreground"
          aria-label={`Notificações${unreadLabel}`}
        >
          <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} />
          {!!unread && (
            <span
              aria-hidden
              className="absolute top-1 right-1 min-w-[16px] h-[16px] px-1 rounded-full bg-gold text-gold-foreground text-[10px] font-bold flex items-center justify-center ring-2 ring-background"
            >
              {unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(380px,calc(100vw-1rem))] p-0">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
          <div className="font-semibold text-sm">Notificações</div>
          <div className="flex items-center gap-1">
            {!!unread && (
              <Button variant="ghost" size="sm" onClick={markAll} className="min-h-9 text-xs">
                <CheckCheck className="h-3.5 w-3.5 mr-1" /> Marcar todas
              </Button>
            )}
            <Button variant="ghost" size="sm" asChild className="min-h-9 text-xs">
              <Link to="/settings/notifications" onClick={() => setOpen(false)}>
                Preferências
              </Link>
            </Button>
          </div>
        </div>
        <div className="max-h-[min(420px,calc(100dvh-10rem))] overflow-y-auto overscroll-contain">
          {items.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              Nenhuma notificação ainda
            </div>
          ) : (
            <ul className="divide-y">
              {items.map((n) => (
                <li
                  key={n.id}
                  className={cn(
                    "group flex items-start gap-2 px-3 py-2 transition-colors hover:bg-muted/40",
                    !n.read_at && "bg-gold/5",
                  )}
                >
                  <div
                    className={cn(
                      "mt-1.5 h-2 w-2 rounded-full flex-shrink-0",
                      !n.read_at ? "bg-gold" : "bg-transparent",
                    )}
                  />
                  <button
                    type="button"
                    className="min-w-0 flex-1 rounded-md py-2 text-left focus-visible:outline-2 focus-visible:outline-ring"
                    onClick={() => void handleClick(n)}
                  >
                    <div className="text-[13px] font-medium text-foreground truncate">
                      {n.title}
                    </div>
                    {n.body && (
                      <div className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
                        {n.body}
                      </div>
                    )}
                    <div className="text-[10px] uppercase tracking-wider text-muted-foreground/70 mt-1">
                      {formatDistanceToNow(new Date(n.created_at), {
                        addSuffix: true,
                        locale: ptBR,
                      })}
                    </div>
                  </button>
                  <div className="flex shrink-0 flex-col gap-1">
                    {!n.read_at && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          markOne(n.id);
                        }}
                        className="grid size-9 place-items-center rounded focus-visible:outline-2 focus-visible:outline-ring hover:bg-background text-muted-foreground hover:text-foreground"
                        aria-label="Marcar como lida"
                      >
                        <Check className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        remove(n.id);
                      }}
                      className="grid size-9 place-items-center rounded focus-visible:outline-2 focus-visible:outline-ring hover:bg-background text-muted-foreground hover:text-destructive"
                      aria-label="Excluir"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
