
import pandas as pd

# قراءة الملف الأول
df1 = pd.read_csv("online_retail_II.csv", sep=";")

# قراءة الملف الثاني
df2 = pd.read_csv("online_retail_II 2.csv", sep=";")

# دمج الملفين
merged_df = pd.concat([df1, df2], ignore_index=True)

# حفظ الملف النهائي بفاصلة عادية
merged_df.to_csv("merged_file.csv", index=False, encoding="utf-8-sig")


print("Files merged successfully!")
