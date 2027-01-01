export type IdeaSupportType = "osborn" | "scamper" | "reverse";

export type IdeaSupportContent = {
  id: IdeaSupportType;
  label: string;
  title: string;
  content: string[];
};
