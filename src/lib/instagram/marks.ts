import marks from "../../../config/instagram-marks.json";

/** The profile picture kept in this repository for an app. It needs no network, so it is every view's first choice. */
export const brandMark = (id: string) =>
  Object.hasOwn(marks, id) ? "/instagram/marks/" + marks[id as keyof typeof marks] + ".png" : undefined;
