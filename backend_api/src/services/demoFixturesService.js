const disclaimer = "Illustrative simulation — not Spark or Databricks output.";

const fixtures = {
    classification: {
        accuracy: 0.875,
        rows: [
            { customer_id: "1001", actual: "retained", predicted: "retained" },
            { customer_id: "1002", actual: "retained", predicted: "retained" },
            { customer_id: "1003", actual: "churned", predicted: "churned" },
            { customer_id: "1004", actual: "retained", predicted: "retained" },
            { customer_id: "1005", actual: "churned", predicted: "retained" },
            { customer_id: "1006", actual: "retained", predicted: "retained" },
            { customer_id: "1007", actual: "retained", predicted: "retained" },
            { customer_id: "1008", actual: "churned", predicted: "churned" }
        ]
    },
    kmeans: {
        clusters: [
            { cluster_id: 0, customer_count: 3, description: "Illustrative occasional lower-value shoppers" },
            { cluster_id: 1, customer_count: 2, description: "Illustrative regular mid-value shoppers" },
            { cluster_id: 2, customer_count: 3, description: "Illustrative high-frequency higher-value shoppers" }
        ]
    },
    fpgrowth: {
        rules: [
            { antecedents: ["Electronics"], consequents: ["High Value"], support: 0.25, confidence: 0.67, lift: 1.34 },
            { antecedents: ["Grocery"], consequents: ["Repeat Customer"], support: 0.25, confidence: 0.75, lift: 1.50 },
            { antecedents: ["Home"], consequents: ["Repeat Customer"], support: 0.25, confidence: 0.80, lift: 1.60 }
        ]
    },
    monthly_sales: {
        rows: [
            { month: "2025-01", revenue: 239.92, units_sold: 8, growth: null },
            { month: "2025-02", revenue: 319.91, units_sold: 9, growth: 0.333 },
            { month: "2025-03", revenue: 144.95, units_sold: 5, growth: -0.547 },
            { month: "2025-04", revenue: 269.92, units_sold: 8, growth: 0.862 }
        ]
    }
};

function getOperationResult(operation) {
    return fixtures[operation] || null;
}

module.exports = { fixtures, getOperationResult, disclaimer };
