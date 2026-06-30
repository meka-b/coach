import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { LinkPlugin } from "@lexical/react/LexicalLinkPlugin";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ListItemNode, ListNode } from "@lexical/list";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";
import { LinkNode } from "@lexical/link";
import { CodeNode } from "@lexical/code";
import {
  $getSelection,
  $isRangeSelection,
  FORMAT_TEXT_COMMAND,
  UNDO_COMMAND,
  REDO_COMMAND,
  $getRoot,
} from "lexical";
import { $setBlocksType } from "@lexical/selection";
import { $createHeadingNode, $createQuoteNode } from "@lexical/rich-text";
import { INSERT_ORDERED_LIST_COMMAND, INSERT_UNORDERED_LIST_COMMAND } from "@lexical/list";
import { TOGGLE_LINK_COMMAND } from "@lexical/link";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Heading2,
  Quote,
  List,
  ListOrdered,
  Code as CodeIcon,
  Link as LinkIcon,
  Undo,
  Redo,
} from "lucide-react";
import { useEffect } from "react";

const editorTheme = {
  paragraph: "mb-2",
  heading: { h1: "text-2xl font-black font-heading mb-2", h2: "text-xl font-black font-heading mb-2", h3: "text-lg font-bold mb-2" },
  list: { ul: "list-disc pl-6 mb-2", ol: "list-decimal pl-6 mb-2", listitem: "mb-0.5" },
  quote: "border-l-4 border-black pl-3 italic text-zinc-700 my-2",
  link: "underline text-blue-700",
  text: {
    bold: "font-bold",
    italic: "italic",
    underline: "underline",
    strikethrough: "line-through",
    code: "bg-zinc-200 px-1 rounded font-mono text-[0.9em]",
  },
  code: "bg-black text-white rounded-lg p-3 my-2 font-mono text-sm block",
};

function ToolbarBtn({ onClick, active, title, testId, children }) {
  return (
    <button
      type="button"
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      title={title}
      data-testid={testId}
      className={`border-2 border-black rounded-md p-1.5 hover-press shadow-neo-sm transition-all ${
        active ? "bg-[#FFE600]" : "bg-white"
      }`}
    >
      {children}
    </button>
  );
}

function Toolbar() {
  const [editor] = useLexicalComposerContext();
  const apply = (cmd, payload) => editor.dispatchCommand(cmd, payload);
  const setHeading = (tag) => {
    editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) {
        $setBlocksType(selection, () => $createHeadingNode(tag));
      }
    });
  };
  const setQuote = () => {
    editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) {
        $setBlocksType(selection, () => $createQuoteNode());
      }
    });
  };
  const insertLink = () => {
    const url = prompt("Bağlantı URL'i:");
    if (url) apply(TOGGLE_LINK_COMMAND, url);
  };

  return (
    <div className="flex flex-wrap gap-1.5 p-2 border-b-2 border-black bg-zinc-50">
      <ToolbarBtn onClick={() => apply(UNDO_COMMAND, undefined)} title="Geri al" testId="tb-undo">
        <Undo className="w-3.5 h-3.5" />
      </ToolbarBtn>
      <ToolbarBtn onClick={() => apply(REDO_COMMAND, undefined)} title="Yinele" testId="tb-redo">
        <Redo className="w-3.5 h-3.5" />
      </ToolbarBtn>
      <span className="w-px bg-black/30 mx-1" />
      <ToolbarBtn onClick={() => apply(FORMAT_TEXT_COMMAND, "bold")} title="Kalın" testId="tb-bold">
        <Bold className="w-3.5 h-3.5" />
      </ToolbarBtn>
      <ToolbarBtn onClick={() => apply(FORMAT_TEXT_COMMAND, "italic")} title="İtalik" testId="tb-italic">
        <Italic className="w-3.5 h-3.5" />
      </ToolbarBtn>
      <ToolbarBtn onClick={() => apply(FORMAT_TEXT_COMMAND, "underline")} title="Altı çizili" testId="tb-underline">
        <Underline className="w-3.5 h-3.5" />
      </ToolbarBtn>
      <ToolbarBtn onClick={() => apply(FORMAT_TEXT_COMMAND, "strikethrough")} title="Üstü çizili" testId="tb-strike">
        <Strikethrough className="w-3.5 h-3.5" />
      </ToolbarBtn>
      <ToolbarBtn onClick={() => apply(FORMAT_TEXT_COMMAND, "code")} title="Kod" testId="tb-code">
        <CodeIcon className="w-3.5 h-3.5" />
      </ToolbarBtn>
      <span className="w-px bg-black/30 mx-1" />
      <ToolbarBtn onClick={() => setHeading("h2")} title="Başlık" testId="tb-h2">
        <Heading2 className="w-3.5 h-3.5" />
      </ToolbarBtn>
      <ToolbarBtn onClick={setQuote} title="Alıntı" testId="tb-quote">
        <Quote className="w-3.5 h-3.5" />
      </ToolbarBtn>
      <ToolbarBtn onClick={() => apply(INSERT_UNORDERED_LIST_COMMAND, undefined)} title="Madde liste" testId="tb-ul">
        <List className="w-3.5 h-3.5" />
      </ToolbarBtn>
      <ToolbarBtn onClick={() => apply(INSERT_ORDERED_LIST_COMMAND, undefined)} title="Numaralı liste" testId="tb-ol">
        <ListOrdered className="w-3.5 h-3.5" />
      </ToolbarBtn>
      <ToolbarBtn onClick={insertLink} title="Bağlantı" testId="tb-link">
        <LinkIcon className="w-3.5 h-3.5" />
      </ToolbarBtn>
    </div>
  );
}

function ResetPlugin({ resetKey }) {
  const [editor] = useLexicalComposerContext();
  useEffect(() => {
    if (resetKey === 0) return;
    editor.update(() => {
      const root = $getRoot();
      root.clear();
    });
  }, [resetKey, editor]);
  return null;
}

export default function LexicalEditor({ onChange, placeholder = "Bir şeyler yaz...", resetKey = 0 }) {
  const initialConfig = {
    namespace: "EgitimKocuEditor",
    theme: editorTheme,
    nodes: [HeadingNode, QuoteNode, ListNode, ListItemNode, LinkNode, CodeNode],
    onError: (e) => console.error("Lexical error", e),
  };

  return (
    <div className="border-2 border-black rounded-xl bg-white overflow-hidden shadow-neo-sm">
      <LexicalComposer initialConfig={initialConfig}>
        <Toolbar />
        <div className="relative px-3 py-2 min-h-[120px]">
          <RichTextPlugin
            contentEditable={
              <ContentEditable
                className="outline-none min-h-[100px] py-1 prose prose-sm max-w-none focus:outline-none"
                data-testid="lexical-content"
              />
            }
            placeholder={
              <div className="pointer-events-none absolute top-2 left-3 text-zinc-400 text-sm">
                {placeholder}
              </div>
            }
            ErrorBoundary={LexicalErrorBoundary}
          />
        </div>
        <HistoryPlugin />
        <ListPlugin />
        <LinkPlugin />
        <ResetPlugin resetKey={resetKey} />
        <OnChangePlugin
          onChange={(editorState) => {
            editorState.read(() => {
              const json = editorState.toJSON();
              const text = $getRoot().getTextContent();
              onChange?.({ json, text });
            });
          }}
        />
      </LexicalComposer>
    </div>
  );
}
