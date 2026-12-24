// セッショントークンを保持する Cookie の名前。
// Next（発行側）と api-worker（検証側）の両方が参照する。入口の Worker は小さく保つため、zod を読まないここから使う。
export const SESSION_COOKIE_NAME = "idea_boost_session";
