export default function ClientPageLoading() {
  return (
    <div role="status" className="flex min-h-screen items-center justify-center bg-studio-bg">
      <div aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-2 border-white/20 border-t-white/70" />
      <span className="sr-only">جارٍ التحميل...</span>
    </div>
  );
}
