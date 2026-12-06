// Built-in menu: common Tamil Nadu / South Indian dishes with approximate nutrition per piece or serving
// (typical home-style portions; restaurant versions with more oil/ghee are higher). Picking one saves it
// to "My foods", where you can adjust the numbers to match your own portions.
import type { Food, Nutrition } from "./diet";

type Item = { name: string; serving: string; per: Nutrition };

const n = (kcal: number, protein: number, carbs: number, fat: number): Nutrition => ({ kcal, protein, carbs, fat });

export const CATALOG: { group: string; items: Item[] }[] = [
  {
    group: "Tiffin",
    items: [
      { name: "Idli", serving: "1 piece", per: n(58, 2, 12, 0.4) },
      { name: "Plain dosa", serving: "1 medium", per: n(120, 2.7, 18, 3.7) },
      { name: "Masala dosa", serving: "1 dosa", per: n(300, 6, 42, 12) },
      { name: "Ghee roast dosa", serving: "1 dosa", per: n(230, 4, 27, 11) },
      { name: "Onion uthappam", serving: "1 piece", per: n(210, 5, 32, 6) },
      { name: "Rava dosa", serving: "1 dosa", per: n(190, 3.5, 26, 8) },
      { name: "Egg dosa", serving: "1 dosa", per: n(200, 9, 18, 10) },
      { name: "Chapati", serving: "1 medium", per: n(100, 3, 18, 2.5) },
      { name: "Phulka (no oil)", serving: "1 piece", per: n(75, 2.5, 15, 0.4) },
      { name: "Parotta", serving: "1 piece", per: n(260, 5, 36, 11) },
      { name: "Poori", serving: "1 piece", per: n(100, 2, 12, 5) },
      { name: "Appam", serving: "1 piece", per: n(120, 2, 24, 1.5) },
      { name: "Idiyappam", serving: "1 piece", per: n(45, 1, 10, 0.2) },
      { name: "Puttu", serving: "1 piece", per: n(200, 4, 42, 1.5) },
      { name: "Ven pongal", serving: "1 cup", per: n(280, 8, 38, 11) },
      { name: "Rava upma", serving: "1 cup", per: n(250, 6, 38, 8) },
      { name: "Medu vada", serving: "1 piece", per: n(135, 4, 13, 8) },
      { name: "Paniyaram", serving: "1 piece", per: n(40, 1, 6, 1.5) },
    ],
  },
  {
    group: "Sides",
    items: [
      { name: "Sambar", serving: "1 cup", per: n(130, 6, 18, 4) },
      { name: "Coconut chutney", serving: "2 tbsp", per: n(70, 1, 3, 6) },
      { name: "Tomato chutney", serving: "2 tbsp", per: n(35, 0.6, 4, 2) },
      { name: "Rasam", serving: "1 cup", per: n(60, 2, 9, 2) },
      { name: "Paruppu (dal)", serving: "1 cup", per: n(180, 10, 26, 4) },
      { name: "Kootu", serving: "1 cup", per: n(150, 6, 18, 6) },
      { name: "Poriyal (veg)", serving: "1 cup", per: n(120, 3, 12, 7) },
      { name: "Kurma (veg)", serving: "1 cup", per: n(180, 4, 14, 12) },
      { name: "Curd", serving: "1 cup", per: n(120, 7, 9, 6) },
      { name: "Buttermilk (mor)", serving: "1 glass", per: n(40, 2, 3, 2) },
    ],
  },
  {
    group: "Rice",
    items: [
      { name: "White rice", serving: "1 cup cooked", per: n(205, 4.2, 45, 0.4) },
      { name: "Curd rice", serving: "1 cup", per: n(230, 6, 33, 8) },
      { name: "Sambar rice", serving: "1 cup", per: n(260, 7, 44, 6) },
      { name: "Lemon rice", serving: "1 cup", per: n(260, 4, 42, 8) },
      { name: "Chicken biryani", serving: "1 plate", per: n(500, 22, 60, 18) },
      { name: "Veg meals (rice, sambar, rasam, poriyal)", serving: "1 plate", per: n(650, 16, 105, 18) },
    ],
  },
  {
    group: "Protein",
    items: [
      { name: "Boiled egg", serving: "1 egg", per: n(78, 6.3, 0.6, 5.3) },
      { name: "Egg white", serving: "1 egg", per: n(17, 3.6, 0.2, 0.1) },
      { name: "Omelette", serving: "1 egg", per: n(100, 7, 1, 7.5) },
      { name: "Chicken breast (cooked)", serving: "100 g", per: n(165, 31, 0, 3.6) },
      { name: "Chicken curry", serving: "1 cup", per: n(280, 26, 8, 16) },
      { name: "Chicken 65", serving: "100 g", per: n(270, 20, 10, 17) },
      { name: "Fish curry", serving: "1 cup", per: n(220, 22, 6, 12) },
      { name: "Fish fry", serving: "1 piece", per: n(150, 15, 4, 8) },
      { name: "Paneer", serving: "100 g", per: n(265, 18, 3.6, 20) },
      { name: "Chana sundal", serving: "1 cup", per: n(210, 10, 30, 5) },
      { name: "Whey protein", serving: "1 scoop", per: n(120, 24, 3, 1.5) },
    ],
  },
  {
    group: "Drinks & snacks",
    items: [
      { name: "Filter coffee (milk, sugar)", serving: "1 cup", per: n(90, 2.5, 12, 3) },
      { name: "Tea (milk, sugar)", serving: "1 cup", per: n(70, 1.5, 10, 2) },
      { name: "Milk (toned)", serving: "1 glass", per: n(120, 6.4, 9.6, 6) },
      { name: "Banana", serving: "1 medium", per: n(105, 1.3, 27, 0.4) },
      { name: "Peanuts", serving: "30 g", per: n(170, 7.5, 5, 14) },
      { name: "Murukku", serving: "1 piece", per: n(80, 1.2, 9, 4.5) },
      { name: "Bajji", serving: "1 piece", per: n(90, 2, 9, 5) },
    ],
  },
];

/** Stable id for a catalog item in diet_foods (letters/digits only). */
export const catalogId = (name: string) => `m${name.toLowerCase().replace(/[^a-z0-9]/g, "")}`.slice(0, 32);

export const catalogFood = (it: Item): Food => ({ name: it.name, serving: it.serving, per: { ...it.per }, uses: 0 });
