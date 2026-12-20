import type { MenuItem } from "./types";

export const SAMPLE_RESTAURANT = {
  name: "Harbor Street Diner",
  address: "123 Harbor St - Sample data",
};

export const SAMPLE_MENU: MenuItem[] = [
  {
    id: "1",
    image_url: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=75",
    name: "Cheeseburger",
    description: "Beef patty, American cheese, lettuce, tomato, sesame bun",
    price: 12.5,
    tags: [],
    image_source: "owner",
    category: "Mains",
  },
  {
    id: "2",
    image_url: "https://images.unsplash.com/photo-1532550907401-a500c9a57435?auto=format&fit=crop&w=900&q=75",
    name: "Grilled Chicken Plate",
    description: "Grilled chicken breast, white rice, steamed broccoli",
    price: 14,
    tags: ["GF"],
    image_source: "ai",
    category: "Mains",
  },
  {
    id: "3",
    image_url: "https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=900&q=75",
    name: "Veggie Pasta",
    description: "Penne, tomato sauce, zucchini, bell pepper",
    price: 11,
    sizes: [
      { label: "Half", price: 8 },
      { label: "Full", price: 11 },
    ],
    tags: ["V"],
    image_source: "ai",
    category: "Mains",
  },
  {
    id: "4",
    image_url: "https://images.unsplash.com/photo-1565299585323-38d6b0865b47?auto=format&fit=crop&w=900&q=75",
    name: "Spicy Chicken Tacos",
    description: "Three corn tortillas, chipotle chicken, onion, cilantro",
    price: 10.5,
    tags: ["GF", "Spicy"],
    image_source: "ai",
    category: "Mains",
  },
  {
    id: "5",
    image_url: "https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=900&q=75",
    name: "French Fries",
    description: "Plain salted fries",
    price: 4,
    sizes: [
      { label: "Small", price: 4 },
      { label: "Large", price: 6 },
    ],
    tags: ["V", "GF"],
    image_source: "owner",
    category: "Sides",
  },
  {
    id: "6",
    image_url: "https://images.unsplash.com/photo-1621263764928-df1444c5e859?auto=format&fit=crop&w=900&q=75",
    name: "Lemonade",
    description: "Fresh-squeezed lemonade",
    price: 3.5,
    sizes: [
      { label: "Small", price: 3.5 },
      { label: "Medium", price: 4.25 },
      { label: "Large", price: 5 },
    ],
    tags: ["V", "GF"],
    image_source: "ai",
    category: "Drinks",
    isDrink: true,
  },
];

export const formatPrice = (n: number) => `$${n.toFixed(2)}`;

