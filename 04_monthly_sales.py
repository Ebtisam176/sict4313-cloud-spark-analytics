from pyspark.sql.functions import col, date_format, sum, countDistinct, avg

INPUT_PATH = "/Volumes/workspace/default/my_dataset/prepared_data"
OUTPUT_PATH = "/Volumes/workspace/default/my_dataset/monthly_sales_analysis"
df = spark.read.parquet(INPUT_PATH)

monthly = (df.filter((col("Quantity") > 0) & (col("Price") > 0))
    .withColumn("Month", date_format("InvoiceDate", "yyyy-MM"))
    .groupBy("Month")
    .agg(sum(col("Quantity")*col("Price")).alias("Monthly_Revenue"),
         countDistinct("Invoice").alias("Total_Invoices"),
         sum("Quantity").alias("Total_Quantity"),
         avg("Price").alias("Average_Price"))
    .orderBy("Month"))
monthly.write.mode("overwrite").parquet(OUTPUT_PATH)
display(monthly)
