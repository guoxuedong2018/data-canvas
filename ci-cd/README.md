# CI/CD 配置模板

本目录包含各 CI/CD 平台的配置模板，选择适合你的平台使用。

## 支持的平台

| 平台 | 配置文件 | 使用方式 |
|------|---------|----------|
| GitHub Actions | `github-actions.yml` | 复制到 `.github/workflows/ci-cd.yml` |
| GitLab CI | `gitlab-ci.yml` | 复制到项目根目录并重命名为 `.gitlab-ci.yml` |
| Jenkins | `Jenkinsfile` | 复制到项目根目录 |

## 快速开始

### GitHub Actions

```bash
# 已配置好，直接使用
# 文件位置: .github/workflows/ci-cd.yml
```

### GitLab CI

```bash
cp ci-cd/gitlab-ci.yml .gitlab-ci.yml
```

在 GitLab 项目设置 → CI/CD → Variables 中配置：
- `CI_REGISTRY`: 镜像仓库地址
- `CI_REGISTRY_USER`: 仓库用户名  
- `CI_REGISTRY_PASSWORD`: 仓库密码

### Jenkins

```bash
cp ci-cd/Jenkinsfile Jenkinsfile
```

在 Jenkins 中配置凭据：
- `docker-registry-credentials`: Docker 仓库凭据
- `deploy-ssh-key`: SSH 部署密钥

## 详细说明

请参考 [部署文档](../docs/DOCKER_DEPLOYMENT.md#cicd-配置) 获取完整的配置指南。
