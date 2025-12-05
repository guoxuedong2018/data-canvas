import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
// trigger deploy 2025年12月 5日 星期五 14时01分32秒 CST
// deploy 1764915609
// retry 1764915858
// deploy 1764920779
// redeploy 1764921671
