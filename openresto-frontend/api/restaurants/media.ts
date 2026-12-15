import { deleteMediaFile, uploadMediaFile } from "../media";

export function uploadLocationImage(restaurantId: number, file: File): Promise<string | null> {
  return uploadMediaFile(`/media/location/${restaurantId}`, file);
}

export function deleteLocationImage(restaurantId: number): Promise<boolean> {
  return deleteMediaFile(`/media/location/${restaurantId}`);
}

export function uploadMenuFile(restaurantId: number, file: File): Promise<string | null> {
  return uploadMediaFile(`/media/menu/${restaurantId}`, file);
}

export function deleteMenuFile(restaurantId: number): Promise<boolean> {
  return deleteMediaFile(`/media/menu/${restaurantId}`);
}
