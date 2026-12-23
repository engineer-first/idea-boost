// 見本では、画面の移動もサーバーの処理も起きない。
const nothing = () => undefined;
const router = {
  push: nothing,
  replace: nothing,
  refresh: nothing,
  back: nothing,
  forward: nothing,
  prefetch: nothing,
};
export const useRouter = () => router;
export const usePathname = () => "/";
export const useSearchParams = () => new URLSearchParams();
export const useParams = () => ({});
export const redirect = nothing;
export const notFound = nothing;
export const unstable_rethrow = nothing;
export const headers = async () => new Headers();
export const cookies = async () => ({
  get: nothing,
  set: nothing,
  delete: nothing,
});
export const revalidatePath = nothing;
export const after = nothing;
export const connection = async () => undefined;
export const getLocale = async () => "ja";
export const getTranslations = async () => (key: string) => key;
export const getMessages = async () => ({});
export const getCloudflareContext = () => ({ env: {} });
export class NextResponse {}
export class NextRequest {}
export const RedirectType = { push: "push", replace: "replace" };
