"use client";

import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";

type User = { id: string; username: string };
type Message = {
  id: string;
  body: string;
  imageUrl?: string | null;
  createdAt: string;
  user: User;
  roomId: string;
};
type ChatData = {
  me: User;
  globalRoom: { id: string; name: string };
  messages: Message[];
  friends: User[];
  rooms: Array<{ id: string; name: string; otherUser: User | null }>;
};

export default function ChatPage() {
  const [data, setData] = useState<ChatData | null>(null);
  const [active, setActive] = useState("all");
  const [body, setBody] = useState("");
  const [friendName, setFriendName] = useState("");
  const [privateMessages, setPrivateMessages] = useState<Message[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");

  const socketRef = useRef<ReturnType<typeof io> | null>(null);
  const activeRef = useRef(active);
  const globalRoomRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  activeRef.current = active;
  globalRoomRef.current = data?.globalRoom.id ?? null;

  useEffect(() => {
    if (!selectedFile) {
      setPreviewUrl("");
      return;
    }

    const url = URL.createObjectURL(selectedFile);
    setPreviewUrl(url);

    return () => URL.revokeObjectURL(url);
  }, [selectedFile]);

  async function load() {
    const r = await fetch("/api/chat", { cache: "no-store" });
    const d = await r.json();

    if (!r.ok) {
      setError(d.error || "Please sign in.");
    } else {
      setData(d);
      setError("");
    }
  }

  // Initialize visitor information and load chat history once.
  useEffect(() => {
    let live = true;

    async function initializeVisitor() {
      const locationConsent =
        window.localStorage.getItem("fgc_location_consent") === "yes";

      try {
        await fetch("/api/visit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ locationConsent })
        });
      } catch {}

      if (live) {
        try {
          await load();
          await fetch("/api/heartbeat", { method: "POST" });
        } catch {
          if (live) setError("Could not load chat.");
        }
      }
    }

    void initializeVisitor();

    const heartbeat = window.setInterval(() => {
      void fetch("/api/heartbeat", { method: "POST" }).catch(() => {});
    }, 30000);

    return () => {
      live = false;
      window.clearInterval(heartbeat);
    };
  }, []);

  // Establish one authenticated Socket.IO connection.
  useEffect(() => {
    const socket = io({
      transports: ["websocket", "polling"]
    });

    socketRef.current = socket;

    socket.on("connect_error", () => {
      setError("Real-time connection failed. Please refresh the page.");
    });

    socket.on("chat:new", (message: Message) => {
      if (!message?.id || !message.roomId) return;

      if (message.roomId === globalRoomRef.current) {
        setData(current => {
          if (!current) return current;

          if (current.messages.some(item => item.id === message.id)) {
            return current;
          }

          return {
            ...current,
            messages: [...current.messages, message]
          };
        });
      }

      if (message.roomId === activeRef.current) {
        setPrivateMessages(current => {
          if (current.some(item => item.id === message.id)) {
            return current;
          }

          return [...current, message];
        });
      }
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

  // Join the selected public or private conversation.
  useEffect(() => {
    if (!data || !socketRef.current) return;

    const roomId =
      active === "all" ? data.globalRoom.id : active;

    socketRef.current.emit(
      "chat:join",
      { roomId },
      (result: { ok: boolean; error?: string }) => {
        if (!result?.ok) {
          setError(result?.error || "Could not join conversation.");
        }
      }
    );
  }, [data, active]);

  // Load private history once when opening a conversation.
  // New messages arrive through Socket.IO, not polling.
  useEffect(() => {
    if (active === "all") {
      setPrivateMessages([]);
      return;
    }

    let live = true;
    setPrivateMessages([]);

    async function loadPrivateHistory() {
      try {
        const r = await fetch(
          `/api/chat/conversations/${active}`,
          { cache: "no-store" }
        );

        if (!r.ok) return;

        const d = await r.json();

        if (live) {
          setPrivateMessages(current => {
            const merged = new Map<string, Message>();

            for (const message of d.messages || []) {
              merged.set(message.id, message);
            }

            for (const message of current) {
              merged.set(message.id, message);
            }

            return Array.from(merged.values()).sort(
              (a, b) =>
                new Date(a.createdAt).getTime() -
                new Date(b.createdAt).getTime()
            );
          });
        }
      } catch {
        if (live) setError("Could not load private messages.");
      }
    }

    void loadPrivateHistory();

    return () => {
      live = false;
    };
  }, [active]);

  const activeRoom = data?.rooms.find(r => r.id === active);

  function choosePhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];

    if (!file) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
      setError("Only JPEG, PNG, and WebP photos are supported.");
      e.target.value = "";
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      setError("Photo must be 8 MB or smaller.");
      e.target.value = "";
      return;
    }

    setError("");
    setSelectedFile(file);
  }

  function send(e: React.FormEvent) {
    e.preventDefault();

    const text = body.trim();
    const socket = socketRef.current;

    if ((!text && !selectedFile) || busy) return;

    if (!socket?.connected) {
      setError("Real-time connection is not ready. Please try again.");
      return;
    }

    setBusy(true);
    setError("");

    async function uploadAndSend() {
      let imageUrl: string | null = null;

      if (selectedFile) {
        const formData = new FormData();
        formData.append("file", selectedFile);

        const response = await fetch("/api/chat/upload", {
          method: "POST",
          body: formData
        });

        const uploadResult = await response.json();

        if (!response.ok || !uploadResult.imageUrl) {
          throw new Error(
            uploadResult.error || "Photo upload failed."
          );
        }

        imageUrl = uploadResult.imageUrl;
      }

      if (!socket) {
        throw new Error("Real-time connection is not available.");
      }

      socket.timeout(10000).emit(
        "chat:send",
        {
          body: text,
          imageUrl,
          roomId: active === "all" ? data?.globalRoom.id : active
        },
        (
          timeoutError: Error | null,
          result: { ok: boolean; error?: string }
        ) => {
          setBusy(false);

          if (timeoutError) {
            setError("Message sending timed out. Please try again.");
            return;
          }

          if (!result?.ok) {
            setError(result?.error || "Message could not be sent.");
            return;
          }

          setBody("");
          setSelectedFile(null);

          if (fileInputRef.current) {
            fileInputRef.current.value = "";
          }
        }
      );
    }

    void uploadAndSend().catch(error => {
      setBusy(false);
      setError(
        error instanceof Error
          ? error.message
          : "Photo or message sending failed."
      );
    });
  }
  async function addFriend(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setNotice("");

    try {
      const r = await fetch("/api/chat/friends", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: friendName })
      });

      const d = await r.json();

      if (!r.ok) {
        setError(d.error || "Could not add friend.");
        return;
      }

      setFriendName("");
      setNotice(
        `${d.friend.username} added. Your private conversation is ready.`
      );

      await load();
      setActive(d.roomId);
    } catch {
      setError("A network error occurred.");
    }
  }

  return (
    <main className="chatPage chatWorkspace">
      <header className="chatHeader">
        <a className="brand" href="/">Private Chat</a>
        <span className="chatSignedIn">
          Signed in as {data?.me.username || "..."}
        </span>
      </header>

      {error && (
        <div className="notice" role="alert">
          {error} <a href="/">Return to sign in</a>
        </div>
      )}

      {notice && <div className="successMessage">{notice}</div>}

      {data && (
        <div className="messengerLayout">
          <aside className="conversationSidebar">
            <h2>Conversations</h2>

            <button
              className={`conversationItem ${active === "all" ? "selected" : ""}`}
              onClick={() => setActive("all")}
            >
              <span className="conversationAvatar">◉</span>
              <span>
                <b>Everyone</b>
                <small>Chat with all users</small>
              </span>
            </button>

            <div className="sidebarLabel">FRIENDS</div>

            {data.friends.map(friend => {
              const room = data.rooms.find(
                r => r.otherUser?.id === friend.id
              );

              return (
                <button
                  key={friend.id}
                  className={`conversationItem ${room?.id === active ? "selected" : ""}`}
                  onClick={() => room && setActive(room.id)}
                >
                  <span className="conversationAvatar">
                    {friend.username.slice(0, 1).toUpperCase()}
                  </span>
                  <span>
                    <b>{friend.username}</b>
                    <small>Private conversation</small>
                  </span>
                </button>
              );
            })}

            <form className="addFriendForm" onSubmit={addFriend}>
              <label htmlFor="friendName">Add a friend</label>
              <input
                id="friendName"
                value={friendName}
                onChange={e => setFriendName(e.target.value)}
                placeholder="Enter username"
                required
              />
              <button className="primary">Add friend</button>
            </form>
          </aside>

          <section className="conversationPanel">
            <div className="conversationTitle">
              <div>
                <div className="eyebrow">
                  {active === "all" ? "PUBLIC ROOM" : "PRIVATE CHAT"}
                </div>
                <h1>
                  {active === "all"
                    ? "Everyone"
                    : activeRoom?.otherUser?.username || "Conversation"}
                </h1>
              </div>
              <span>{active === "all" ? "All members" : "Friends"}</span>
            </div>

            <section className="chatBox" aria-label="Conversation">
              {active === "all" && data.messages.length === 0 && (
                <p className="emptyChat">
                  No messages yet. Start the conversation.
                </p>
              )}

              {(active === "all" ? data.messages : privateMessages).map(m => {
                const own = m.user.id === data.me.id;

                return (
                  <article
                    className={`messageRow ${own ? "messageOwn" : "messageOther"}`}
                    key={m.id}
                  >
                    <div className="messageBubble">
                      <div className="messageMeta">
                        <b>{own ? "You" : m.user.username}</b>
                        <small>{new Date(m.createdAt).toLocaleString()}</small>
                      </div>

                      {m.imageUrl && (
                        <img
                          className="messageImage"
                          src={m.imageUrl}
                          alt="Shared photo"
                          loading="lazy"
                        />
                      )}

                      {m.body && <p>{m.body}</p>}
                    </div>
                  </article>
                );
              })}

              {active !== "all" && privateMessages.length === 0 && (
                <p className="emptyChat">
                  This is the start of your private conversation.
                </p>
              )}
            </section>

            {selectedFile && (
              <div className="photoPreview">
                <img src={previewUrl} alt="Photo preview" />
                <div>
                  <b>{selectedFile.name}</b>
                  <small>{(selectedFile.size / 1024 / 1024).toFixed(2)} MB</small>
                </div>
                <button
                  type="button"
                  className="removePhoto"
                  onClick={() => {
                    setSelectedFile(null);
                    if (fileInputRef.current) {
                      fileInputRef.current.value = "";
                    }
                  }}
                  disabled={busy}
                >
                  Remove
                </button>
              </div>
            )}

            <form className="sendForm" onSubmit={send}>
              <input
                ref={fileInputRef}
                className="photoFileInput"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={choosePhoto}
                aria-label="Choose a photo"
              />

              <button
                type="button"
                className="photoButton"
                onClick={() => fileInputRef.current?.click()}
                disabled={busy}
              >
                Photo
              </button>

              <input
                aria-label="Message"
                value={body}
                onChange={e => setBody(e.target.value)}
                placeholder="Write a message..."
                maxLength={2000}
              />

              <button
                className="primary"
                disabled={busy || (!body.trim() && !selectedFile)}
              >
                {busy ? "Sending..." : "Send"}
              </button>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}