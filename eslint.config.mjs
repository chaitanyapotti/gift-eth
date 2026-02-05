import toruslabsTypescript from "@toruslabs/eslint-config-typescript";

export default [
  ...toruslabsTypescript,
  {
    rules: {
      "no-console": 0,
    },
  },
];
