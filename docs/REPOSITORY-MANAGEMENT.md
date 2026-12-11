# MANAGERONDUTY-CXR — nguồn mã chính

V3.99: Manager là nguồn phát triển và phát hành duy nhất cho các module Manager. Không chuyển URL, không xóa repo độc lập, không chuyển dữ liệu Supabase/Google Drive. EREPORT chỉ lưu cục bộ.

- index.html + v*.js/css: ứng dụng và các module hiện tại (giữ đường dẫn để không làm hỏng cache, kiểm thử, bản offline).
- forms/, ereport-offline/: biểu mẫu và ứng dụng offline.
- rns/: Read & Sign tích hợp.
- supabase/functions/: nguồn chuẩn của 7 Edge Functions, gồm hai function trước đây thiếu được lấy từ bản đang chạy; các file server/*.ts trùng được giữ làm mirror tương thích để các quy trình cũ không hỏng. Khi sửa phải đối chiếu cả hai; CI kiểm tra mirror.
- server/*.sql: lịch sử migration, chưa chạy lại.
- tests/, .github/workflows/: kiểm thử và phát hành Pages.
- docs/, HDSD.md: hướng dẫn và quản lý thay đổi.

Repo cũ BAOCAOMANAGERONDUTY và SAGSCXR-RNS giữ nguyên để phục hồi hoặc phục vụ ứng dụng độc lập. E-REPORT-SAGS và Manhcuong vẫn độc lập; không chỉnh sửa. Google Drive OAuth/CORS và Supabase secrets nằm ngoài git, không đưa vào repository. Không tự chạy migration hay deploy functions.
