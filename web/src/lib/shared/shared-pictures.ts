import { Capacitor } from "@capacitor/core";

import { Share } from "@/lib/shared/share-out";

/** The pictures another app shared, as files; null when the phone no longer has them. */
export async function readSharedPictures(id: string): Promise<File[] | null> {
  const { gone, pictures } = await Share.pictures({ id });
  if (gone) return null;
  return Promise.all(
    pictures.map(async ({ path, name, type }) => {
      const response = await fetch(Capacitor.convertFileSrc(path));
      if (!response.ok) throw new Error("A shared picture couldn't be read");
      return new File([await response.blob()], name, { type });
    }),
  );
}

export function dropSharedPictures(id: string): void {
  void Share.drop({ id }).catch(() => {});
}
