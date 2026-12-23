export type IdeaSupportType = "osborn" | "scamper" | "reverse" | "industry";

export type IdeaSupportContent = {
  id: IdeaSupportType;
  label: string;
  title: string;
  content: string[];
};
