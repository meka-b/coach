import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function MarkdownText({ children }) {
  return (
    <div className="prose prose-sm max-w-none prose-headings:font-heading prose-headings:font-black prose-headings:mt-3 prose-headings:mb-2 prose-p:my-2 prose-li:my-0.5 prose-code:bg-zinc-200 prose-code:px-1 prose-code:rounded prose-code:text-[0.9em] prose-pre:bg-black prose-pre:text-white prose-pre:rounded-lg prose-pre:p-3 prose-strong:font-bold">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  );
}
