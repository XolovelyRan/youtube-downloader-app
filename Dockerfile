# Gunakan Linux basis Node.js
FROM node:18-bullseye-slim

# 1. Update Linux dan Install dependensi wajib:
#    - python3 (untuk yt-dlp)
#    - ffmpeg (untuk convert)
#    - curl (untuk download yt-dlp)
RUN apt-get update && \
    apt-get install -y python3 python3-pip ffmpeg curl && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/*

# 2. Download yt-dlp versi terbaru langsung dari GitHub
RUN curl -L https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp
# Beri izin eksekusi
RUN chmod a+rx /usr/local/bin/yt-dlp

# 3. Masuk ke folder kerja di dalam server
WORKDIR /app

# 4. Copy file package.json dan install library npm
COPY package.json ./
RUN npm install

# 5. Copy semua file project ke dalam server
COPY . .

# 6. Buka port 5000 (standard)
EXPOSE 5000

# 7. Jalankan Server
CMD ["node", "server.js"]