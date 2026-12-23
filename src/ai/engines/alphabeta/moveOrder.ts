/** Move ordering for the 3x3 board: center → corners → edges. Maximizes alpha-beta cutoffs. */
export const MOVE_ORDER_3X3: readonly number[] = [4, 0, 2, 6, 8, 1, 3, 5, 7];
